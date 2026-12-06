// Operates the team's Testnet instance with the role keys saved by testnet-unified.ts.
// The keys stay in the DPAPI file; only the Windows user who created it can open them.
//
//   node scripts/instance-admin.ts add-verifier <roles.dpapi> <registry C…> <G…>
//   node scripts/instance-admin.ts verify       <roles.dpapi> <registry C…> <G…>
//   node scripts/instance-admin.ts reject       <roles.dpapi> <registry C…> <G…>
//   node scripts/instance-admin.ts revoke       <roles.dpapi> <registry C…> <G…>
//   node scripts/instance-admin.ts record       <roles.dpapi> <registry C…> <G…>
//   node scripts/instance-admin.ts render-env   <roles.dpapi> <output file>
//   node scripts/instance-admin.ts demo-verifier <roles.dpapi> <registry C…> <output file>
//     Creates and funds the judges' demo verifier, names it with add_verifier and writes
//     DEMO_VERIFIER_SECRET for Render to <output file> (paste it, then delete the file).
//   node scripts/instance-admin.ts home-domain  <roles.dpapi> <domain>
//     Sets the organization account's home_domain (SEP-1), so wallets and the portal can check that
//     <domain>/.well-known/stellar.toml lists the account that receives the donations.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { Address, Contract, Keypair, Operation, StrKey } from "@stellar/stellar-sdk";
import { build, fund, read, requireTestnetOptIn, send, submit } from "./testnet-helpers.ts";

const [command, rolesPath, target, account] = process.argv.slice(2);
assert.ok(command && rolesPath, "Usage: node scripts/instance-admin.ts <command> <roles.dpapi> ...");

const encrypted = (await readFile(rolesPath, "utf8")).trim();
const roles = JSON.parse(execFileSync("pwsh.exe", ["-NoProfile", "-NonInteractive", "-Command",
  "$e=[Console]::In.ReadToEnd().Trim(); $s=ConvertTo-SecureString $e; " +
  "[Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))",
], { input: encrypted, encoding: "utf8", stdio: ["pipe", "pipe", "ignore"] }).trim());

if (command === "render-env") {
  assert.ok(target, "Pass the output file");
  const lines = ["SEP10_SIGNING_SECRET", "JWT_SECRET", "EXPEDIENT_DATA_KEY"].map((key) => `${key}=${roles[key]}`);
  await writeFile(target, lines.join("\n") + "\n", { flag: "wx", mode: 0o600 });
  console.log(`Wrote the three server secrets to ${target}. Paste them in Render and delete the file.`);
  process.exit(0);
}

requireTestnetOptIn();
if (command === "home-domain") {
  assert.ok(target && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(target) && target.length <= 32, "Pass a domain of up to 32 characters");
  const organization = Keypair.fromSecret(roles.organization);
  await submit("set home_domain", organization, await build(organization, Operation.setOptions({ homeDomain: target })));
  console.log(`${organization.publicKey()} now declares home_domain ${target}`);
  process.exit(0);
}
assert.ok(target && StrKey.isValidContract(target), "Pass the registry contract ID");
if (command === "demo-verifier") {
  assert.ok(account, "Pass the output file");
  const demo = Keypair.random();
  await fund(demo);
  const admin = Keypair.fromSecret(roles.admin);
  const registry = new Contract(target);
  const demoAddress = Address.fromString(demo.publicKey()).toScVal();
  await send("add demo verifier", admin, registry.call("add_verifier", demoAddress));
  assert.equal(await read(admin, registry.call("is_verifier", demoAddress)), true);
  await writeFile(account, `DEMO_VERIFIER_SECRET=${demo.secret()}
`, { flag: "wx", mode: 0o600 });
  console.log(`Demo verifier ${demo.publicKey()} is a verifier of ${target}. Secret written to ${account}.`);
  process.exit(0);
}
assert.ok(account && StrKey.isValidEd25519PublicKey(account), "Pass the Stellar account G…");
const registry = new Contract(target);
const subject = Address.fromString(account).toScVal();
const admin = Keypair.fromSecret(roles.admin);
const verifier = Keypair.fromSecret(roles.verifier);

switch (command) {
  case "add-verifier":
    await send("add verifier", admin, registry.call("add_verifier", subject));
    assert.equal(await read(admin, registry.call("is_verifier", subject)), true);
    console.log(`${account} is now a verifier of ${target}`);
    break;
  case "verify":
  case "reject":
  case "revoke":
    await send(command, verifier, registry.call(command, Address.fromString(verifier.publicKey()).toScVal(), subject));
    break;
  case "record":
    console.log(await read(admin, registry.call("get_record", subject)));
    break;
  default:
    throw new Error(`Unknown command ${command}`);
}
