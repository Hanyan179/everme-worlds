import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scopes = ['src/components/admin', 'src/routes/admin'];
const selectOwner = 'src/components/admin/AdminFields.tsx';
const selectBase = 'src/components/ui/select';
const liquidSelectBase = 'src/components/liquid-glass/glass-select';

function isSelectImport(specifier, filename) {
  if (specifier === '@astryxdesign/core/Selector') return true;
  if (specifier === '@ui-sdk/react/select') return true;
  if (specifier === '@radix-ui/react-select' || specifier.startsWith('@radix-ui/react-select/')) return true;
  const resolved = specifier.startsWith('@/')
    ? `src/${specifier.slice(2)}`
    : specifier.startsWith('.')
      ? path.posix.normalize(path.posix.join(path.posix.dirname(filename), specifier))
      : null;
  const clean = resolved?.replace(/\.[cm]?[jt]sx?$/, '');
  return clean === selectBase || clean === liquidSelectBase;
}

function violations(source, filename) {
  const tree = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found = [];
  function report(node, message) {
    const { line } = tree.getLineAndCharacterOfPosition(node.getStart(tree));
    found.push(`${filename}:${line + 1} ${message}`);
  }
  function isFormBridge(node) {
    const attributes = new Map(
      node.attributes.properties
        .filter(ts.isJsxAttribute)
        .map((attribute) => [attribute.name.getText(tree), attribute.initializer]),
    );
    const className = attributes.get('className');
    const hidden = attributes.get('aria-hidden');
    const tabIndex = attributes.get('tabIndex');
    const tabValue = tabIndex && ts.isJsxExpression(tabIndex) ? tabIndex.expression : undefined;
    return (
      filename === selectOwner &&
      className &&
      ts.isStringLiteral(className) &&
      className.text === 'adm-select-native' &&
      hidden &&
      ts.isStringLiteral(hidden) &&
      hidden.text === 'true' &&
      tabValue &&
      ts.isPrefixUnaryExpression(tabValue) &&
      tabValue.operator === ts.SyntaxKind.MinusToken &&
      ts.isNumericLiteral(tabValue.operand) &&
      tabValue.operand.text === '1'
    );
  }
  function visit(node) {
    const controlsOwner = filename === 'src/components/admin/AdminGlass.tsx' || filename === selectOwner;
    if (!controlsOwner && (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node))) {
      const tag = node.tagName.getText(tree);
      const type = node.attributes.properties.find(
        (a) => ts.isJsxAttribute(a) && a.name.getText(tree) === 'type',
      )?.initializer;
      const kind = type && ts.isStringLiteral(type) ? type.text : '';
      if (tag === 'input' && kind !== 'file') report(node, '后台常规输入、勾选和切换须使用 AdminGlass 共享控件。');
      if (tag === 'textarea' && filename !== 'src/components/admin/ArticleComposer.tsx')
        report(node, '普通多行字段使用 AdminTextarea，保留写作对话输入的独立语义。');
      if (
        node.attributes.properties.some(
          (a) =>
            ts.isJsxAttribute(a) &&
            a.name.getText(tree) === 'className' &&
            a.initializer &&
            ts.isStringLiteral(a.initializer) &&
            a.initializer.text.split(/\s+/).includes('adm-icon-btn'),
        )
      )
        report(node, '行操作使用 AdminButton，链接用 asChild。');
    }
    if (
      !controlsOwner &&
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      [
        '@ui-sdk/react/checkbox',
        '@ui-sdk/react/switch',
        '@ui-sdk/react/button',
        '@/components/ui/button',
        '@/components/ui/switch',
      ].includes(node.moduleSpecifier.text)
    )
      report(node, '基础操作控件只在共享适配层引入。');

    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      node.tagName.getText(tree) === 'select' &&
      !isFormBridge(node)
    ) {
      report(node, '后台单选下拉统一使用 AdminSelect，不能重新引入原生 <select>。');
    }
    if (
      ts.isCallExpression(node) &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0]) &&
      node.arguments[0].text === 'select'
    ) {
      const name = ts.isPropertyAccessExpression(node.expression)
        ? node.expression.name.text
        : node.expression.getText(tree);
      if (name === 'createElement') report(node, '后台不得通过 createElement 绕过 AdminSelect。');
    }
    if (
      filename !== selectOwner &&
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      isSelectImport(node.moduleSpecifier.text, filename)
    ) {
      report(node, '选择器基座只由 AdminFields.tsx 引入；业务页面请复用 AdminSelect。');
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return found;
}

function filesIn(directory) {
  return fs.readdirSync(path.join(root, directory), { withFileTypes: true }).flatMap((entry) => {
    const relative = `${directory}/${entry.name}`;
    if (entry.isDirectory()) return filesIn(relative);
    return entry.isFile() && /\.tsx?$/.test(entry.name) && !/\.(test|spec)\.tsx?$/.test(entry.name) ? [relative] : [];
  });
}

if (process.argv.includes('--self-test')) {
  const file = 'src/components/admin/Example.tsx';
  assert.equal(violations('const Demo = () => <select><option /></select>', file).length, 1);
  assert.equal(violations('const Demo = () => <select />', file).length, 1);
  assert.equal(violations('React.createElement("select", {})', file).length, 1);
  assert.equal(violations('const note = "<select>"; // <select>\nconst Demo = () => <AdminSelect />', file).length, 0);
  assert.equal(violations('import * as S from "@radix-ui/react-select";', file).length, 1);
  assert.equal(violations('import * as S from "@radix-ui/react-select";', selectOwner).length, 0);
  assert.equal(violations('import { Select } from "../ui/select";', file).length, 1);
  assert.equal(violations('import { Select } from "../../components/ui/select.tsx";', file).length, 1);
  assert.equal(violations('import { Select } from "../ui/select.js";', file).length, 1);
  assert.equal(violations('import { Select } from "@/components/ui/select.tsx";', file).length, 1);
  assert.equal(violations('import { AdminSelect } from "./AdminFields";', file).length, 0);
  assert.equal(violations('import "../ui/select.css";', file).length, 0);
  const bridge = '<select className="adm-select-native" aria-hidden="true" tabIndex={-1} />';
  assert.equal(violations(bridge, selectOwner).length, 0);
  assert.equal(violations(bridge, file).length, 1);
  assert.equal(violations('<select />', selectOwner).length, 1);
  assert.equal(violations('<select className="adm-select-native" />', selectOwner).length, 1);
  assert.equal(violations('import { Selector } from "@astryxdesign/core/Selector";', file).length, 1);
  assert.equal(violations('import { Selector } from "@astryxdesign/core/Selector";', selectOwner).length, 0);
  assert.equal(violations('import { Select } from "@ui-sdk/react/select";', file).length, 1);
  assert.equal(violations('import { Select } from "@ui-sdk/react/select";', selectOwner).length, 0);
  assert.equal(violations('import { GlassSelect } from "@/components/liquid-glass/glass-select";', file).length, 1);
  assert.equal(violations('import { GlassSelect } from "../liquid-glass/glass-select.tsx";', file).length, 1);
  for (const source of [
    '<input />',
    '<input type="checkbox"/>',
    '<input type="radio"/>',
    '<textarea/>',
    '<button className="adm-icon-btn"/>',
    'import { Switch } from "@ui-sdk/react/switch"',
  ])
    assert.equal(violations(source, file).length, 1);
  for (const source of ['<input type="file" hidden/>', '<AdminInput />', '<AdminChoiceCard type="radio"/>'])
    assert.equal(violations(source, file).length, 0);
  assert.equal(violations('<input type="checkbox"/>', 'src/components/admin/AdminGlass.tsx').length, 0);
  console.log('Admin UI guard self-check: 32 passed.');
} else {
  const files = scopes.flatMap(filesIn).sort();
  const errors = files.flatMap((file) => violations(fs.readFileSync(path.join(root, file), 'utf8'), file));
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exitCode = 1;
  } else {
    console.log(`Admin UI guard: ${files.length} files checked for selectors, form fields and row actions.`);
  }
}
