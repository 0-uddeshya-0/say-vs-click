/* Entry for `node --test tests/` (Node 22 resolves a directory argument as a module, so the directory needs an index).
 * `node --test` without arguments finds the *.test.ts files by itself and runs each in its own process. */
import "./design.test.ts";
import "./session.test.ts";
import "./tracking.test.ts";
import "./recovery.test.ts";
import "./questionnaire.test.ts";
import "./lifecycle.test.ts";
import "./payload.test.ts";
import "./apps-script.test.ts";
