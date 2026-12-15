import { runTrialCli } from '../src/trial-packet';

void runTrialCli(process.argv.slice(2)).then(code => {
  process.exitCode = code;
});
