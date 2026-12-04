import { createHash } from "node:crypto";
import {
  createPublicClient,
  type Address,
  type Hex,
  type WaitForCallsStatusReturnType,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { arbitrumSepolia } from "viem/chains";
import type { SendCallsParams } from "../actions/sendCalls.js";
import { generateKeyPairSigner } from "@solana/kit";
import { fromKitSigner } from "../adapters/fromKitSigner.js";
import { createSmartWalletClient } from "../client.js";
import type { SmartWalletClient, SolanaSmartWalletClient } from "../types.js";
import { apiTransport, publicTransport } from "./setup.js";

// We want to test both the "unroll each step" method and the full e2e "sendCalls" method.
export const sendVariants: Array<
  (
    client: SmartWalletClient,
    input: SendCallsParams,
  ) => Promise<WaitForCallsStatusReturnType>
> = [
  // Send calls
  async (client, input) => {
    const result = await client.sendCalls(input);
    expect(result.id).toBeDefined();
    return client.waitForCallsStatus({ id: result.id });
  },
  // Prepare, sign, send calls
  async (client, input) => {
    const preparedCalls = await client.prepareCalls(input);
    const signedCalls = await client.signPreparedCalls(preparedCalls);
    const result = await client.sendPreparedCalls({
      ...signedCalls,
      ...(input.capabilities?.permissions != null
        ? { capabilities: { permissions: input.capabilities.permissions } }
        : {}),
    });

    expect(result.id).toBeDefined();

    return client.waitForCallsStatus({ id: result.id });
  },
];

export function mustGetEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} must be set to a freshly generated testnet private key (e.g. from \`cast wallet new\`).`,
    );
  }
  return value;
}

// Arbitrary fixed namespace for UUIDv5 derivation.
const ACCOUNT_ID_NAMESPACE = "6f1b3a52-8d0e-4c7a-9b52-3e1f0a7d4c18";

/**
 * Derives a deterministic UUIDv5 from a signer address and a label. The server
 * rejects an account id already registered by a different signer, so ids must
 * be unique per signer. Re-running with the same signer yields the same id.
 *
 * @param {Address} signerAddress The signer the account is requested for
 * @param {string} label Distinguishes multiple accounts for one signer
 * @returns {string} A deterministic UUIDv5
 */
export function deriveAccountId(signerAddress: Address, label: string): string {
  const hash = createHash("sha1")
    .update(Buffer.from(ACCOUNT_ID_NAMESPACE.replaceAll("-", ""), "hex"))
    .update(`${signerAddress.toLowerCase()}:${label}`)
    .digest();
  hash[6] = (hash[6]! & 0x0f) | 0x50;
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function createEvmTestClients() {
  const signer = privateKeyToAccount(
    mustGetEnv("TEST_SIGNER_PRIVATE_KEY") as Hex,
  );
  const client = createSmartWalletClient({
    transport: apiTransport,
    chain: arbitrumSepolia,
    signer,
  });
  const publicClient = createPublicClient({
    chain: arbitrumSepolia,
    transport: publicTransport,
  });
  return { client, publicClient, signer };
}

export const GIVEN_TYPED_DATA = {
  types: {
    Person: [
      { name: "name", type: "string" },
      { name: "wallet", type: "address" },
    ],
    Mail: [
      { name: "from", type: "Person" },
      { name: "to", type: "Person" },
      { name: "contents", type: "string" },
    ],
  },
  primaryType: "Mail" as const,
  domain: {
    name: "Ether Mail",
    version: "1",
    chainId: 1,
    verifyingContract: "0xbbc68f94D29d52EE8D4994E54d6ED0fEAeb99C2c" as Address,
  },
  message: {
    from: {
      name: "Alice",
      wallet: "0xFC24e57486116026740634F629ffC4E5C95A6893",
    },
    to: {
      name: "Bob",
      wallet: "0xe7a26f006EAA562308C5df235C02BFB9a5849177",
    },
    contents: "Hello, Bob!",
  },
} as const;

const SYSTEM_PROGRAM = "11111111111111111111111111111111";

export function noopTransferCall(from: string) {
  return {
    programId: SYSTEM_PROGRAM,
    data: "0x020000000000000000000000" as const,
    accounts: [
      { pubkey: from, isSigner: true, isWritable: true },
      { pubkey: from, isSigner: false, isWritable: true },
    ],
  };
}

export async function createSolanaTestClient(): Promise<SolanaSmartWalletClient> {
  const kitSigner = await generateKeyPairSigner();
  return createSmartWalletClient({
    transport: apiTransport,
    chain: "solana:devnet",
    signer: fromKitSigner(kitSigner),
    paymaster: {
      policyId: process.env.TEST_SOLANA_PAYMASTER_POLICY_ID!,
    },
  });
}
