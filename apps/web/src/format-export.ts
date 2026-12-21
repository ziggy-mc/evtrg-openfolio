import { format } from 'prettier/standalone';
import html from 'prettier/plugins/html';
import postcss from 'prettier/plugins/postcss';
import babel from 'prettier/plugins/babel';
import estree from 'prettier/plugins/estree';
export async function readableSource(source: string, parser: 'html' | 'css' | 'babel') {
  try {
    return await format(source, {
      parser,
      plugins: [html, postcss, babel, estree],
      printWidth: 100,
      tabWidth: 2,
    });
  } catch {
    return source;
  } // Preserve user-authored source even when its syntax is incomplete.
}
