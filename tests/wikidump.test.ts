// Titles -> Wikidata items from English Wikipedia's database dumps (scripts/wikidump.ts). Rows as in the real dumps.
import { describe, expect, it } from 'vitest';
import { parseProp, parseRedirect, resolveTitles } from '../scripts/wikidump';

describe('the database dumps', () => {
  it("reads a page's Wikidata item from page_props, and nothing from its other properties", () => {
    expect(parseProp("(12,'wikibase_item','Q6199',NULL),")).toEqual([12, 'Q6199']);
    expect(parseProp("(25,'wikibase_item','Q1436063',NULL);")).toEqual([25, 'Q1436063']); // the last row of an INSERT
    expect(parseProp("(12,'wikibase-shortdesc','Political philosophy and movement',NULL),")).toBeUndefined();
    expect(parseProp("(12,'toc','',NULL),")).toBeUndefined();
    expect(parseProp('INSERT INTO `page_props` VALUES')).toBeUndefined();
  });
  it("reads a redirect's target, unescaped, and only to an article", () => {
    expect(parseRedirect("(10,0,'Computer_accessibility','',''),")).toEqual([10, 'Computer_accessibility']);
    expect(parseRedirect("(1457,0,'Alzheimer\\'s_disease','',''),")).toEqual([1457, "Alzheimer's_disease"]);
    expect(parseRedirect("(99,0,'AC\\\\DC_(song)','','Intro'),")).toEqual([99, 'AC\\DC_(song)']);
    expect(parseRedirect("(724,4,'Nupedia_and_Wikipedia','',''),")).toBeUndefined(); // a Wikipedia: page
  });
  it("gives each title its page's item, or its redirect target's, and leaves the rest for the API", () => {
    const pageIds = new Map([['Anarchism', 12], ['Anarchist', 300], ['Brand_new_page', 900], ['Redirect_to_unread', 301], ['No_item', 13]]);
    const items = new Map([[12, 'Q6199']]);
    const redirects = new Map([[300, 'Anarchism'], [301, 'Never_read']]);
    const got = resolveTitles([...pageIds.keys(), 'No_page_id'], pageIds, items, redirects);
    expect([...got]).toEqual([['Anarchism', 'Q6199'], ['Anarchist', 'Q6199']]);
  });
});
