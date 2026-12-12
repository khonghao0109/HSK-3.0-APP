// jest-e2e.json sets `testTimeout` to 30 000 ms (GĐ5-TAIL B1): e2e tests run
// against a real PostgreSQL on a machine shared by several sessions, and under
// load a request plus its DB round trips can pass Jest's 5 s default without
// anything being wrong. JSON has no comments, so the reason lives here.
import { applyE2eEnvironmentDefaults } from './e2e-environment';

applyE2eEnvironmentDefaults();
