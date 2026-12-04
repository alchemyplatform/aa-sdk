import {
  createPublicClient,
  type Address,
  type PublicClient,
  zeroAddress,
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

export function mustGetEnv(
  name: string,
  description = "a freshly generated testnet private key (e.g. from `cast wallet new`)",
): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} must be set to ${description}.`);
  }
  return value;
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
  return { client, publicClient };
}

/**
 * Makes sure the client's default 7702 account is delegated onchain, so ERC-1271
 * verification works. A signer that has never sent a 7702 transaction has no
 * code, and its signatures can't be verified (the server only applies 6492
 * wrapping to counterfactual accounts, not 7702 ones). No-op once delegated.
 *
 * @param {SmartWalletClient} client The client whose default account to delegate
 * @param {PublicClient} publicClient A public client for the same chain
 */
export async function ensureAccountDelegated(
  client: SmartWalletClient,
  publicClient: PublicClient,
) {
  const code = await publicClient.getCode({ address: client.account.address });
  if (code?.startsWith("0xef0100")) return;

  const result = await client.sendCalls({
    calls: [{ to: zeroAddress, value: 0n }],
    capabilities: {
      paymaster: {
        policyId: mustGetEnv(
          "TEST_PAYMASTER_POLICY_ID",
          "a paymaster policy id",
        ),
      },
    },
  });
  const status = await client.waitForCallsStatus({ id: result.id });
  expect(status.status).toBe("success");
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
