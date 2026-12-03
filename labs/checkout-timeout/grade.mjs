import { grade } from './private/checkout.mjs';

process.exitCode = await grade();
