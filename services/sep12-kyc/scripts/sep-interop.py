"""Exercise the public SEP endpoints with the independent Python Stellar SDK."""

import argparse
from datetime import datetime, timezone
from importlib.metadata import version
import json
from pathlib import Path
import subprocess
import tomllib
from urllib.parse import urlsplit

import requests
from stellar_sdk import Keypair, Network, Server, Signer, TransactionBuilder
from stellar_sdk.sep.stellar_web_authentication import read_challenge_transaction

SERVICE = Path(__file__).resolve().parents[1]
NETWORK = Network.TESTNET_NETWORK_PASSPHRASE


def call(method, url, expected, **kwargs):
    response = requests.request(method, url, timeout=20, allow_redirects=False, **kwargs)
    if response.status_code != expected:
        raise RuntimeError(f"{method} {urlsplit(url).path}: expected {expected}, got {response.status_code}")
    return response


def testnet_accounts():
    horizon = Server("https://horizon-testnet.stellar.org")
    donor, organization, cosigner = (Keypair.random() for _ in range(3))
    for account in (donor, organization):
        call("GET", "https://friendbot.stellar.org", 200, params={"addr": account.public_key})
    envelope = (
        TransactionBuilder(horizon.load_account(donor.public_key), NETWORK, 100)
        .append_set_options_op(
            master_weight=1, low_threshold=1, med_threshold=2, high_threshold=2,
            signer=Signer.ed25519_public_key(cosigner.public_key, 1),
        )
        .set_timeout(60)
        .build()
    )
    envelope.sign(donor)
    result = horizon.submit_transaction(envelope)
    assert result["successful"]
    return donor, organization, cosigner, result["hash"]


def exercise(origin, donor, organization, cosigner):
    discovery = call("GET", origin + "/.well-known/stellar.toml", 200)
    assert discovery.headers.get("Access-Control-Allow-Origin") == "*"
    info = tomllib.loads(discovery.text)
    assert info["NETWORK_PASSPHRASE"] == NETWORK
    auth = info["WEB_AUTH_ENDPOINT"]
    customer = info["KYC_SERVER"] + "/customer"
    assert all(urlsplit(url)[:2] == urlsplit(origin)[:2] for url in (auth, customer))

    def login(account, extra=None):
        challenge = call("GET", auth, 200, params={"account": account.public_key}).json()
        assert challenge["network_passphrase"] == NETWORK
        parsed = read_challenge_transaction(
            challenge["transaction"], info["SIGNING_KEY"], [urlsplit(origin).hostname],
            urlsplit(auth).netloc, NETWORK,
        )
        assert parsed.client_account_id == account.public_key
        envelope = parsed.transaction
        envelope.sign(account)
        if extra:
            failure = call("POST", auth, 400, json={"transaction": envelope.to_xdr()})
            assert failure.json()["error"] == "Invalid SEP-10 signatures"
            envelope.sign(extra)
        payload = {"transaction": envelope.to_xdr()}
        token = call("POST", auth, 200, json=payload).json()["token"]
        replay = call("POST", auth, 400, json=payload)
        assert "consumed" in replay.json()["error"]
        return {"Authorization": "Bearer " + token}

    samples = json.loads((SERVICE / "fixtures/synthetic.json").read_text(encoding="utf-8"))
    for kind, account, extra in (("donor", donor, cosigner), ("organization", organization, None)):
        headers = login(account, extra)
        before = call("GET", customer, 200, headers=headers, params={"type": kind}).json()
        assert before["status"] == "NEEDS_INFO"
        required = {name for name, field in before["fields"].items() if not field.get("optional")}
        assert required == set(samples[kind][0])
        assert before["fields"]["consent_ley_1581"]["optional"] is True
        result = call("PUT", customer, 202, headers=headers, json={"type": kind, **samples[kind][0]}).json()
        after = call("GET", customer, 200, headers=headers, params={"id": result["id"]}).json()
        assert after["status"] == "PROCESSING"
        assert set(after["provided_fields"]) == set(samples[kind][0])
        assert all(field["status"] == "PROCESSING" for field in after["provided_fields"].values())
    return {"donor": "NEEDS_INFO → PROCESSING", "organization": "NEEDS_INFO → PROCESSING",
            "insufficientSignaturesRejected": True, "multisigAccepted": True, "replayRejected": True}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group(required=True)
    modes.add_argument("--testnet", action="store_true",
                        help="Fund temporary accounts and configure a real multisig account on Testnet.")
    modes.add_argument("--offline", action="store_true", help="Use local ledger fixtures and make no Testnet requests.")
    parser.add_argument("--evidence", type=Path, help="Path for a new public proof JSON in Testnet mode.")
    args = parser.parse_args()
    if args.testnet and (not args.evidence or args.evidence.exists()):
        parser.error("Testnet mode requires a new evidence file")
    if args.offline and args.evidence:
        parser.error("Offline mode does not produce public Testnet evidence")
    server_args = ["node", "scripts/interop-server.ts"]
    if args.testnet:
        donor, organization, cosigner, setup_tx = testnet_accounts()
    else:
        donor, organization, cosigner = (Keypair.random() for _ in range(3))
        server_args += ["--offline", donor.public_key, organization.public_key, cosigner.public_key]
    with subprocess.Popen(server_args, cwd=SERVICE,
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) as server:
        try:
            origin = server.stdout.readline().strip()
            assert origin.startswith("http://127.0.0.1:")
            outcomes = exercise(origin, donor, organization, cosigner)
        finally:
            server.stdin.close()
            server.wait(timeout=20)
    assert server.returncode == 0
    if args.offline:
        print("Offline SEP interoperability checks passed.")
        return
    evidence = {"network": "testnet", "stellarSdk": version("stellar-sdk"),
                "recordedAt": datetime.now(timezone.utc).isoformat(),
                "multisigSetupTransaction": setup_tx, "donorAccount": donor.public_key,
                "organizationAccount": organization.public_key, "cosigner": cosigner.public_key,
                "mediumThreshold": 2, "eachSignerWeight": 1, **outcomes}
    with args.evidence.open("x", encoding="utf-8") as output:
        json.dump(evidence, output, indent=2, ensure_ascii=False)
        output.write("\n")
    print("SEP interoperability checks passed. Public proof:", args.evidence)


if __name__ == "__main__":
    main()
