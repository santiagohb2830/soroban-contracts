/* A local diagnostic only. Keep the XDR and JWT out of the UI and storage. */
const button = document.querySelector("#sign");
const status = document.querySelector("#status");
async function response(request) {
  const result = await request;
  const body = await result.json();
  if (!result.ok) throw new Error(body.error || "La API rechazó la solicitud");
  return body;
}

button.addEventListener("click", async () => {
  button.disabled = true;
  status.textContent = "Conectando Rabet…";
  try {
    if (!window.rabet) throw new Error("Abre esta página en el perfil de Chrome que tiene Rabet");
    const sdk = window.StellarSdk;
    const { publicKey } = await window.rabet.connect();
    if (!sdk.StrKey.isValidEd25519PublicKey(publicKey)) throw new Error("Rabet no devolvió una dirección Stellar");
    const metadata = await fetch("/.well-known/stellar.toml").then((res) => res.text());
    const signingKey = /^SIGNING_KEY = "(G[A-Z2-7]{55})"$/m.exec(metadata)?.[1];
    if (!signingKey) throw new Error("No se encontró la clave pública SEP-10");
    const { transaction, network_passphrase: network } = await response(fetch("/auth?account=" + publicKey));
    if (network !== sdk.Networks.TESTNET) throw new Error("La red del desafío no es testnet");
    const issued = sdk.WebAuth.readChallengeTx(transaction, signingKey, network, location.hostname, location.host);
    if (issued.clientAccountID !== publicKey || !sdk.WebAuth.verifyTxSignedBy(issued.tx, signingKey)) {
      throw new Error("El desafío no corresponde a la cuenta o al servidor esperado");
    }

    status.textContent = "Confirma el desafío en Rabet…";
    const signed = await window.rabet.sign(transaction, "testnet");
    if (!signed?.xdr) throw new Error("Rabet no devolvió el XDR firmado");
    const tx = sdk.TransactionBuilder.fromXDR(signed.xdr, network);
    if (!sdk.WebAuth.verifyTxSignedBy(tx, signingKey)) throw new Error("Falta la firma original del servidor");
    const { token } = await response(fetch("/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transaction: signed.xdr }),
    }));
    const own = await response(fetch("/customer?type=donor", { headers: { Authorization: "Bearer " + token } }));
    status.textContent = "SEP-10 confirmado con Rabet. El JWT dio acceso a SEP-12: " + own.status;
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : "Conexión o firma cancelada en Rabet";
  } finally {
    button.disabled = false;
  }
});
