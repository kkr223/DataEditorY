import { describe, expect, test } from 'bun:test';
import { luaCatalog } from '#lib/data/lua-intel/catalog.generated.ts';
import {
  clearLuaSemanticDocumentCache,
  getCallInfoAt,
  getFunctionSymbols,
  getHoverInfoAt,
  getLuaSemanticDocument,
  getVisibleSymbolsAt,
  type LuaSemanticTextModel,
} from './semantic';

function createModel(source: string, versionId = 1, uri = `inmemory://semantic-test-${versionId}.lua`): LuaSemanticTextModel {
  const lines = source.split('\n');
  return {
    uri: {
      toString() {
        return uri;
      },
    },
    getValue() {
      return source;
    },
    getVersionId() {
      return versionId;
    },
    getLineContent(lineNumber: number) {
      return lines[lineNumber - 1] ?? '';
    },
  };
}

describe('lua semantic document', () => {
  test('rebuilds cached hints when the catalog changes without a text edit', () => {
    const model = createModel('Duel.Destroy(nil, 0)', 1, 'inmemory://semantic-catalog-replacement.lua');
    const original = luaCatalog.functions.find((item) => item.name === 'Duel.Destroy')!;
    const first = getLuaSemanticDocument(model, luaCatalog);
    const replacement = {
      ...luaCatalog,
      functions: luaCatalog.functions.map((item) => item.name === original.name
        ? { ...item, description: 'Installed function documentation.' }
        : item),
    };
    const second = getLuaSemanticDocument(model, replacement);
    expect(second === first).toBe(false);
    const hover = getHoverInfoAt(second, { lineNumber: 1, column: 8 });
    expect(hover?.kind === 'catalog-function' ? hover.item.description : '')
      .toBe('Installed function documentation.');
  });

  test('reuses catalog indexes across document versions', () => {
    const uri = 'inmemory://semantic-cache-test.lua';
    const first = getLuaSemanticDocument(createModel('local a=1', 1, uri), luaCatalog);
    const second = getLuaSemanticDocument(createModel('local a=2', 2, uri), luaCatalog);

    expect(second).not.toBe(first);
    expect(second.catalogIndexes).toBe(first.catalogIndexes);

    clearLuaSemanticDocumentCache(uri);
    const recreated = getLuaSemanticDocument(createModel('local a=2', 2, uri), luaCatalog);
    expect(recreated).not.toBe(second);
    expect(recreated.catalogIndexes).toBe(second.catalogIndexes);
  });

  test('collects function symbols from AST declarations', () => {
    const source = [
      'local function helper(e,tp)',
      'end',
      '',
      'function s.target(e,tp,eg,ep,ev,re,r,rp,chk)',
      'end',
      '',
      'function c12345678.initial_effect(c)',
      'end',
      '',
    ].join('\n');

    const document = getLuaSemanticDocument(createModel(source), luaCatalog);
    const symbols = getFunctionSymbols(document);

    expect(symbols.map((item) => item.name)).toEqual([
      'helper',
      's.target',
      'c12345678.initial_effect',
    ]);
    expect(document.scopeTree.some((item) => item.kind === 'function')).toBe(true);
  });

  test('keeps parameters visible during incomplete editing states', () => {
    const source = [
      'local s,id=GetID()',
      'function s.target(e,tp,eg,ep,ev,re,r,rp,chk)',
      '  local c=e:GetHandler()',
      '  tp',
      'end',
      '',
    ].join('\n');

    const document = getLuaSemanticDocument(createModel(source, 2), luaCatalog);
    const visible = getVisibleSymbolsAt(document, { lineNumber: 4, column: 5 });

    expect(visible.some((item) => item.name === 'tp' && item.kind === 'parameter')).toBe(true);
    expect(visible.some((item) => item.name === 'c' && item.kind === 'local')).toBe(true);
  });

  test('resolves method calls from inferred local variable types', () => {
    const source = [
      'function s.initial_effect(c)',
      '  local e1=Effect.CreateEffect(c)',
      '  e1:SetDescription(',
      'end',
      '',
    ].join('\n');

    const document = getLuaSemanticDocument(createModel(source, 3), luaCatalog);
    const callInfo = getCallInfoAt(document, { lineNumber: 3, column: 21 });
    const hoverInfo = getHoverInfoAt(document, { lineNumber: 3, column: 8 });

    expect(callInfo?.target?.kind).toBe('catalog');
    expect(callInfo?.target?.kind === 'catalog' ? callInfo.target.item.name : '').toBe('Effect.SetDescription');
    expect(hoverInfo?.kind).toBe('catalog-function');
    expect(hoverInfo?.kind === 'catalog-function' ? hoverInfo.item.name : '').toBe('Effect.SetDescription');
  });

  test('resolves hover information for chained method calls', () => {
    const source = [
      'function s.target(e,tp,eg,ep,ev,re,r,rp,chk)',
      '  return e:GetHandler():IsLocation(LOCATION_MZONE)',
      'end',
      '',
    ].join('\n');

    const document = getLuaSemanticDocument(createModel(source, 5), luaCatalog);
    const hoverInfo = getHoverInfoAt(document, { lineNumber: 2, column: 25 });

    expect(hoverInfo?.kind).toBe('catalog-function');
    expect(hoverInfo?.kind === 'catalog-function' ? hoverInfo.item.name : '').toBe('Card.IsLocation');
  });

  test('resolves hover on intermediate member of a chained call', () => {
    const source = [
      'function s.operation(e,tp,eg,ep,ev,re,r,rp)',
      '  local g=Duel.GetReleaseGroup(tp)',
      '  local tc=g:GetFirst()',
      'end',
      '',
    ].join('\n');

    const document = getLuaSemanticDocument(createModel(source, 6), luaCatalog);
    const hoverInfo = getHoverInfoAt(document, { lineNumber: 3, column: 14 });

    expect(hoverInfo?.kind).toBe('catalog-function');
    expect(hoverInfo?.kind === 'catalog-function' ? hoverInfo.item.name : '').toBe('Group.GetFirst');
  });

  test('resolves hover on first half of a chained call on the same line', () => {
    const source = [
      'function s.operation(e,tp,eg,ep,ev,re,r,rp)',
      '  local tc=Duel.GetReleaseGroup(tp):GetFirst()',
      'end',
      '',
    ].join('\n');

    const document = getLuaSemanticDocument(createModel(source, 7), luaCatalog);
    const hoverInfo = getHoverInfoAt(document, { lineNumber: 2, column: 22 });

    expect(hoverInfo?.kind).toBe('catalog-function');
    expect(hoverInfo?.kind === 'catalog-function' ? hoverInfo.item.name : '').toBe('Duel.GetReleaseGroup');
  });

  test('infers later variables from multiple catalog return values', () => {
    const source = [
      'function s.operation(e,tp)',
      '  local g,tc=Duel.Pair()',
      '  return tc:IsLocation(LOCATION_MZONE)',
      'end',
      '',
    ].join('\n');
    const catalog = {
      ...luaCatalog,
      functions: [
        ...luaCatalog.functions,
        {
          name: 'Duel.Pair',
          namespace: 'Duel',
          shortName: 'Pair',
          signature: 'Duel.Pair()',
          returnType: 'Group, Card',
          parameters: [],
          description: '',
          raw: '',
          category: 'Test',
        },
      ],
    };

    const document = getLuaSemanticDocument(createModel(source, 8), catalog);
    const hoverInfo = getHoverInfoAt(document, { lineNumber: 3, column: 15 });

    expect(hoverInfo?.kind).toBe('catalog-function');
    expect(hoverInfo?.kind === 'catalog-function' ? hoverInfo.item.name : '').toBe('Card.IsLocation');
  });

  test('resolves members from union return types beyond the first type', () => {
    const source = [
      'function s.operation(e,tp)',
      '  local target=Duel.CardOrGroup()',
      '  return target:GetFirst()',
      'end',
      '',
    ].join('\n');
    const catalog = {
      ...luaCatalog,
      functions: [
        ...luaCatalog.functions,
        {
          name: 'Duel.CardOrGroup',
          namespace: 'Duel',
          shortName: 'CardOrGroup',
          signature: 'Duel.CardOrGroup()',
          returnType: 'Card|Group',
          parameters: [],
          description: '',
          raw: '',
          category: 'Test',
        },
      ],
    };

    const document = getLuaSemanticDocument(createModel(source, 9), catalog);
    const hoverInfo = getHoverInfoAt(document, { lineNumber: 3, column: 18 });

    expect(hoverInfo?.kind).toBe('catalog-function');
    expect(hoverInfo?.kind === 'catalog-function' ? hoverInfo.item.name : '').toBe('Group.GetFirst');
  });

  test('infers types for non-local variable assignments such as sg=g:SelectSubGroup(...)', () => {
    const source = [
      'function s.spctg(e,tp,eg,ep,ev,re,r,rp,chk,c)',
      '  local g=Duel.GetMatchingGroup(s.rlcheck,tp,LOCATION_ONFIELD+LOCATION_HAND,0,e:GetHandler(),tp)',
      '  sg=g:SelectSubGroup(tp,s.gcheck,true,2,2,tp)',
      '  if sg then',
      '    sg:KeepAlive()',
      '  end',
      'end',
      '',
    ].join('\n');

    const document = getLuaSemanticDocument(createModel(source, 10), luaCatalog);
    const hoverInfo = getHoverInfoAt(document, { lineNumber: 5, column: 10 });

    expect(hoverInfo?.kind).toBe('catalog-function');
    expect(hoverInfo?.kind === 'catalog-function' ? hoverInfo.item.name : '').toBe('Group.KeepAlive');
  });
});

