/**
 * The ESLint configuration, which turns the project's coding rules into errors.
 */

// The parser, the documentation rules and the project's own rules.
import typescriptEslint from "typescript-eslint";
import jsdocPlugin from "eslint-plugin-jsdoc";
import { codingRulesPlugin } from "./vendor/incordex/tools/coding-rules/index.js";

/** The fewest characters that a name may have. */
const MINIMUM_NAME_LENGTH = 3;

/** The severity that makes a broken rule fail the check. */
const ERROR = "error";

/** Shortened words that must be written out. */
const FORBIDDEN_SHORT_NAMES = [
  "acc", "addr", "arg", "args", "arr", "buf", "btn", "cb", "cfg", "cnt", "ctx", "cur", "curr", "err", "idx", "len",
  "msg", "num", "obj", "opts", "param", "params", "prev", "pos", "priv", "ptr", "pub", "ref", "res", "sig", "str",
  "tmp", "temp", "txid", "txs", "utxo", "val", "vals",
];

/** The syntax that the project does not use. */
const FORBIDDEN_SYNTAX = [
  { selector: ":matches(ForStatement, ForInStatement, ForOfStatement, WhileStatement, DoWhileStatement)", message: "Use a native iterating method in a method of its own instead of a loop." },
  { selector: "Literal[raw='null'], TSNullKeyword", message: "Do not use null." },
  { selector: "Identifier[name='undefined'], TSUndefinedKeyword", message: "Do not use undefined." },
  { selector: "Identifier[name='NaN']", message: "Do not use NaN." },
  { selector: "ChainExpression", message: "Optional chaining produces undefined. Use an Optional." },
  { selector: ":matches(TSPropertySignature, PropertyDefinition, Identifier)[optional=true]", message: "An optional member can be undefined. Use an Optional." },
  { selector: "VariableDeclaration[declare!=true] > VariableDeclarator[init=null]", message: "Give every variable a value when it is declared." },
];

/** The rules that apply to every file. */
const SHARED_RULES = {
  "coding-rules/comment-above": ERROR,
  "coding-rules/empty-line-above-comment": ERROR,
  "coding-rules/isolated-iteration": ERROR,
  "no-restricted-syntax": [ERROR, ...FORBIDDEN_SYNTAX],
  "id-length": [ERROR, { min: MINIMUM_NAME_LENGTH }],
  "id-denylist": [ERROR, ...FORBIDDEN_SHORT_NAMES],
  "prefer-const": ERROR,
  "no-var": ERROR,
  eqeqeq: ERROR,
  curly: ERROR,
  "jsdoc/require-jsdoc": [ERROR, { require: { FunctionDeclaration: true, MethodDefinition: true, ClassDeclaration: true } }],
  "jsdoc/require-description": ERROR,
  "jsdoc/require-param": ERROR,
  "jsdoc/require-param-description": ERROR,
  "jsdoc/check-param-names": ERROR,
  "jsdoc/require-returns": [ERROR, { forceRequireReturn: true }],
};

/** The complete configuration. */
export default typescriptEslint.config(
  { ignores: ["node_modules/**", "vendor/**", "distribution/**", "packages/desktop/source-tauri/**"] },
  {
    files: ["**/*.js"],
    plugins: { "coding-rules": codingRulesPlugin, jsdoc: jsdocPlugin },
    rules: { ...SHARED_RULES, "no-magic-numbers": [ERROR, { enforceConst: true }] },
  },
  {
    files: ["packages/**/*.ts"],
    plugins: { "coding-rules": codingRulesPlugin, jsdoc: jsdocPlugin, "@typescript-eslint": typescriptEslint.plugin },
    languageOptions: { parser: typescriptEslint.parser, parserOptions: { projectService: true } },
    rules: {
      ...SHARED_RULES,
      "coding-rules/no-nullish-type": ERROR,
      "@typescript-eslint/no-magic-numbers": [ERROR, { enforceConst: true, ignoreReadonlyClassProperties: true }],
      "@typescript-eslint/no-explicit-any": ERROR,
      "@typescript-eslint/no-non-null-assertion": ERROR,
      "@typescript-eslint/switch-exhaustiveness-check": [ERROR, { considerDefaultExhaustiveForUnions: true }],
      "jsdoc/require-returns-description": ERROR,
    },
  },
);
