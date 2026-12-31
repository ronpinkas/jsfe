/**
 * Names used but never declared, in src's plain JavaScript: a variable, or a field read or written as this.<name> that its
 * class does not have. tsc emits these files unchecked, so such a slip reached the tests as a failure of every expression
 * (2026-12-31). Run by the build, before anything is emitted. Other type findings in the JSDoc files are not this check's.
 * The flow definitions (src/forms/*flows.js) hold functions that run in the expression sandbox, where jsfe's own functions are
 * supplied by name: there, a name some src file declares as a top-level function is declared.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const extra = process.argv.slice(2).map((f) => path.resolve(f));   // files to check besides src's (the check's own test)
const config = ts.getParsedCommandLineOfConfigFile(path.join(ROOT, 'tsconfig.json'), { noEmit: true, declaration: false, declarationMap: false, checkJs: true, strict: false }, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: (d) => { throw new Error(ts.flattenDiagnosticMessageText(d.messageText, '\n')); } });
const program = ts.createProgram([...config.fileNames, ...extra], { ...config.options, ...(extra.length ? { rootDir: undefined } : {}) });
const UNDECLARED = new Set([2304, 2552]), NO_FIELD = new Set([2339, 2551]);
const sources = program.getSourceFiles().filter((f) => !f.isDeclarationFile && !f.fileName.includes('/node_modules/') && !f.fileName.includes('/vendor/'));
const functions = new Set(sources.flatMap((f) => f.statements.flatMap((n) => ts.isFunctionDeclaration(n) && n.name ? [n.name.text]
   : ts.isVariableStatement(n) ? n.declarationList.declarations.filter((v) => ts.isIdentifier(v.name) && v.initializer && (ts.isArrowFunction(v.initializer) || ts.isFunctionExpression(v.initializer))).map((v) => v.name.text) : [])));
const found = [];
for (const file of sources.filter((f) => f.fileName.endsWith('.js'))) {
   for (const d of program.getSemanticDiagnostics(file)) {
      const onThis = NO_FIELD.has(d.code) && file.text.slice(0, d.start).endsWith('this.');
      if (!UNDECLARED.has(d.code) && !onThis) continue;
      if (UNDECLARED.has(d.code) && /flows\.js$/.test(file.fileName) && functions.has(file.text.substr(d.start, d.length))) continue;
      const { line } = file.getLineAndCharacterOfPosition(d.start);
      found.push(`${path.relative(ROOT, file.fileName)}:${line + 1} ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`);
   }
}
if (found.length) { console.error(`check-names: ${found.length} undeclared name(s)\n${found.join('\n')}`); process.exit(1); }
console.log('check-names: every name used in src is declared');
