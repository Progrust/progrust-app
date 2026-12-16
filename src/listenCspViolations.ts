// 読み込んだときに、CSP の違反の受け取りを始める（documents/spec/non-functional/logging.md「CSP の違反」）。
// main.tsx の最初の import にして、画面の部品（Monaco Editor、Remotion など）のモジュールを評価する前に始める。
import { startCspViolationLogging } from "./cspViolations";

startCspViolationLogging();
