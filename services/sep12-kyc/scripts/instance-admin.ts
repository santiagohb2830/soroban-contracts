// Operates the team's Testnet instance with the role keys saved by testnet-unified.ts.
// The keys stay in the DPAPI file; only the Windows user who created it can open them.
//
//   node scripts/instance-admin.ts add-verifier <roles.dpapi> <registry C…> <G…>
//   node scripts/instance-admin.ts verify       <roles.dpapi> <registry C…> <G…>
//   node scripts/instance-admin.ts reject       <roles.dpapi> <registry C…> <G…>
//   node scripts/instance-admin.ts revoke       <roles.dpapi> <registry C…> <G…>
//   node scripts/instance-admin.ts record       <roles.dpapi> <registry C…> <G…>
//   node scripts/instance-admin.ts render-env   <roles.dpapi> <output file>
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { Address, Contract, Keypair, StrKey } from "@stellar/stellar-sdk";
import { read, requireTestnetOptIn, send } from "./testnet-helpers.ts";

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
assert.ok(target && StrKey.isValidContract(target), "Pass the registry contract ID");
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
