/**
 * The confirm-token flow comes from the fleet kit (`confirmPreview`,
 * `callConfirmed` in `@chrischall/mcp-utils/test`). A harness created WITHOUT
 * an elicitation handler is a client that cannot be prompted, so under the
 * default MCP_CONFIRM_MODE (ask-user) the first call returns a preview plus a
 * `confirmToken` and only a repeat call with it proceeds.
 *
 * This file only narrows the kit's `preview: unknown` for field assertions.
 */
import { confirmPreview, type TestHarness } from '@chrischall/mcp-utils/test';

/** Phase 1's preview as a record, for assertions on what would be sent. */
export async function previewOf(
  harness: TestHarness,
  name: string,
  args: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  return (await confirmPreview(harness, name, args)).preview as Record<string, unknown>;
}
