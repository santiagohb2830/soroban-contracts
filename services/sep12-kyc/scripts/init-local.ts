import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { Keypair } from "@stellar/stellar-sdk";

const demo = [
  "PUBLIC_URL=http://127.0.0.1:8787",
  "PORT=8787",
  "DEMO_DB_DIR=.data/postgres",
  "RABET_PROBE=1",
  `SEP10_SIGNING_SECRET=${Keypair.random().secret()}`,
  `JWT_SECRET=${randomBytes(32).toString("base64")}`,
  `EXPEDIENT_DATA_KEY=${randomBytes(32).toString("base64")}`,
  "IDENTITY_REGISTRY_ID=CCH3E7DYLWERETQ27VDT32ADJVGM7TWHWZOSQCOF3NDFZQLHTH57CEX4",
  "STELLAR_READ_SOURCE=GCEODOBXF5RN45VLBDYIPJBLUX5JKTWOC5ZYOOT7C5YZ3BB5VSVOL4PB",
  "CORS_ORIGINS=http://localhost:8001,http://127.0.0.1:8001",
  "",
].join("\n");

try {
  await writeFile(".env", demo, { flag: "wx", mode: 0o600 });
  console.log("Created local .env with separate demo secrets");
} catch (error) {
  if (error && typeof error === "object" && "code" in error && error.code === "EEXIST") {
    console.log("Existing .env kept");
  } else {
    throw error;
  }
}
