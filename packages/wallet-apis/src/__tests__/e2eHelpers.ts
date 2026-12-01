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

export const DEFAULT_SIGNER_PRIVATE_KEY =
  "0xd7b061ef04d29cf68b3c89356678eccec9988de8d5ed892c19461c4a9d65925d";
export const DEFAULT_7702_SIGNER_PRIVATE_KEY =
  "0x00d35c6d307b5cddeb70aeed96ee27a551fee58bf1a43858477e6c11f9172ba8";

// The inline snapshots below are counterfactual addresses of the default signer.
// They can't be derived locally, so they're only asserted when the default key is in use.
export const usingDefaultSigner = !process.env.TEST_SIGNER_PRIVATE_KEY;

export function createEvmTestClients() {
  const signer = privateKeyToAccount(
    (process.env.TEST_SIGNER_PRIVATE_KEY as Hex | undefined) ??
      DEFAULT_SIGNER_PRIVATE_KEY,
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
  return { client, publicClient };
}

export const givenTypedData = {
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
