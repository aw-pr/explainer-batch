import { loadDotEnv, loadedDotEnvSources } from './env';
import { preprocessInputs } from './preprocess';
import { submitBatch, pollAndRetrieve, printStatus, runSync } from './batch';
import { getProviderFromArgs, isProviderName, parseOpenAIAuthMode, type ProviderName } from './providers';
import { resolveFigureDataModel, resolveVisionModel, resolveVisionVerifyModel } from './model-config';
import { resolveVisionProvider, visionAuthAvailable } from './vision';
import { admitSubscriptionSync, installSubscriptionPolicy } from './sync-policy';

// Fill-only: never overrides a real shell export or an op-fetch injection.
loadDotEnv();

const COMMANDS = ['process', 'submit', 'poll', 'status'] as const;
type Command = typeof COMMANDS[number];

function usage(): void {
  console.log(`
Usage: npm run <command> [batch-id] [--provider claude|openai] [--sync]

  process          Full pipeline: preprocess PDFs → submit batch → poll → save JSON + deterministic HTML
  submit           Preprocess PDFs → submit batch only (returns batch ID, exits)
  poll [id]        Poll latest pending batch (or specific id) and save results when done
  status           Print status of all batches from state.json

Options:
  --provider claude|openai    Select provider (default: claude)
  --sync                      Synchronous mode, subscriptions only ("process" only). Never uses an API key.
                              Claude: CLAUDE_CODE_OAUTH_TOKEN, with no ANTHROPIC_API_KEY set.
                              OpenAI: Codex ChatGPT login (codex login), with no OPENAI_API_KEY set
                              in the shell, .env, .env.local or the Codex auth file.
                              Repair, optional OpenAI lanes and figure vision stay on the subscription.

Examples:
  npm run process -- --provider openai --sync      OpenAI sync on the Codex ChatGPT login
  PROVIDER=claude EXTRA_ARGS=--sync SESSION_NAME=explainer-claude-sync npm run process:secure:tmux
                                                   Claude sync on OAuth (secure route)
  npm run process -- --provider openai             OpenAI API batch (OPENAI_API_KEY)
  npm run process -- --provider claude             Claude API batch (ANTHROPIC_API_KEY)
`);
}

function parseCommandArgs(command: Command): { provider: ProviderName; batchId?: string; providerExplicit: boolean; syncMode: boolean } {
  const args = process.argv.slice(3);
  const provider = getProviderFromArgs(args);
  const providerExplicit = args.includes('--provider') || Boolean(process.env.PROVIDER);
  const nonFlagArgs = args.filter(arg => !arg.startsWith('--') && !isProviderName(arg));
  const batchId = command === 'poll' ? nonFlagArgs[0] : undefined;
  const syncMode = args.includes('--sync');
  return { provider, batchId, providerExplicit, syncMode };
}

function assertProviderAuth(provider: ProviderName, command: Command, syncMode: boolean): void {
  if (syncMode && command === 'submit') {
    throw new Error('--sync is only supported with "process". Use "process --sync" for synchronous execution.');
  }
  if (syncMode && command === 'process') {
    installSubscriptionPolicy(admitSubscriptionSync(provider, process.env, loadedDotEnvSources()));
    return;
  }
  if (provider === 'claude') {
    const hasApiKey = Boolean(process.env.ANTHROPIC_API_KEY);
    const hasCliToken = Boolean(process.env.CLAUDE_CODE_OAUTH_TOKEN);
    if (!hasApiKey && !hasCliToken) {
      throw new Error(
        'Claude auth not configured. Set ANTHROPIC_API_KEY in .env.local, ' +
        'or export CLAUDE_CODE_OAUTH_TOKEN for max-plan sync mode.'
      );
    }
    if (!syncMode && !hasApiKey) {
      throw new Error(
        'Claude batch mode requires ANTHROPIC_API_KEY. ' +
        'Add --sync to use max-plan mode (CLAUDE_CODE_OAUTH_TOKEN) instead.'
      );
    }
  }
  if (provider === 'openai') {
    const mode = parseOpenAIAuthMode();
    if (mode === 'none') {
      throw new Error('OpenAI auth not configured. Set OPENAI_API_KEY in .env.local');
    }
    if (mode === 'codex_cli' && !syncMode) {
      throw new Error('OpenAI batch API requires OPENAI_API_KEY. Add --sync to use codex CLI sync mode instead.');
    }
  }
}

async function main(): Promise<void> {
  const command = process.argv[2] as Command | undefined;

  if (!command || !COMMANDS.includes(command as Command)) {
    usage();
    process.exit(1);
  }

  const parsed = parseCommandArgs(command);

  if (command === 'status') {
    printStatus(parsed.providerExplicit ? parsed.provider : undefined);
    return;
  }

  assertProviderAuth(parsed.provider, command, parsed.syncMode);

  if (visionAuthAvailable()) {
    const visionProvider = resolveVisionProvider();
    resolveVisionModel(visionProvider);
    resolveVisionVerifyModel(visionProvider);
    resolveFigureDataModel(visionProvider);
  }

  if (command === 'poll') {
    console.log('\n── Poll ─────────────────────────────────────────');
    await pollAndRetrieve(parsed.provider, parsed.batchId);
    return;
  }

  console.log('\n── Preprocess ───────────────────────────────────');
  const items = await preprocessInputs();

  if (items.length === 0) {
    console.log('Nothing to process. Drop PDFs into input/ or add URLs to input/urls.txt');
    process.exit(0);
  }

  if (parsed.syncMode) {
    console.log('\n── Run sync ─────────────────────────────────────');
    const syncId = await runSync(parsed.provider, items);
    console.log(`\nSync run ID: ${syncId}`);
    return;
  }

  console.log('\n── Submit batch ─────────────────────────────────');
  const batchId = await submitBatch(parsed.provider, items);

  if (command === 'submit') {
    console.log(`\nBatch ID: ${batchId}`);
    console.log('Run "npm run poll -- --provider <claude|openai>" to retrieve results when ready.');
    return;
  }

  console.log('\n── Poll & retrieve ──────────────────────────────');
  await pollAndRetrieve(parsed.provider, batchId);
}

main().catch(err => {
  if (err instanceof Error) {
    console.error(`Error: ${err.message}`);
  } else {
    console.error(err);
  }
  process.exit(1);
});
