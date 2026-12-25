// VS Code's icons: Codicons for the interface, and two of the Seti file icons from the font it ships.
import bell from "@vscode/codicons/src/icons/bell.svg?raw";
import chevron from "@vscode/codicons/src/icons/chevron-down.svg?raw";
import close from "@vscode/codicons/src/icons/close.svg?raw";
import debug from "@vscode/codicons/src/icons/debug-alt.svg?raw";
import dot from "@vscode/codicons/src/icons/circle-filled.svg?raw";
import error from "@vscode/codicons/src/icons/error.svg?raw";
import extensions from "@vscode/codicons/src/icons/extensions.svg?raw";
import files from "@vscode/codicons/src/icons/files.svg?raw";
import gear from "@vscode/codicons/src/icons/settings-gear.svg?raw";
import account from "@vscode/codicons/src/icons/account.svg?raw";
import more from "@vscode/codicons/src/icons/ellipsis.svg?raw";
import preview from "@vscode/codicons/src/icons/open-preview.svg?raw";
import remote from "@vscode/codicons/src/icons/remote.svg?raw";
import search from "@vscode/codicons/src/icons/search.svg?raw";
import source from "@vscode/codicons/src/icons/source-control.svg?raw";
import split from "@vscode/codicons/src/icons/split-horizontal.svg?raw";
import warning from "@vscode/codicons/src/icons/warning.svg?raw";

const CODICONS = { account, bell, chevron, close, debug, dot, error, extensions, files, gear, more, preview, remote, search, source, split, warning };
export const Icon = ({ name }: { name: keyof typeof CODICONS }) => <span class={"icon i-" + name} aria-hidden="true" dangerouslySetInnerHTML={{ __html: CODICONS[name] }} />;

/*! The two file icons are from seti-ui. MIT License, Copyright (c) 2014 Jesse Weed

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
const REACT = "M68.8 60.6Q68.8 60.9 68.8 61.4Q69.4 67.5 69.4 70.5Q69.4 73.6 67.9 75.6Q66.4 77.6 64.1 77.8Q61.8 78.3 59.1 77.2Q57.1 76.2 53.5 73.8Q51.2 72.3 50 71.6Q46.9 74.1 45 75.3Q43.4 76.4 41.9 76.9Q39.1 78.1 36.7 77.7Q34.3 77.2 32.9 75.3Q31.4 73.4 31.4 70.3Q31.3 67.2 31.9 60.3Q28.1 59.1 26.2 57.8Q23.7 56.6 21.2 54.1Q19.2 52 19.3 49.5Q19.4 47.1 21.6 45Q23.2 43.1 25.9 41.8Q27.5 40.9 30.9 39.7Q31.1 39.7 31.6 39.5Q32 39.4 32.2 39.4L31.3 32.5Q31.2 30.3 31.9 26.6Q32.6 24 34.8 22.9Q36.9 21.8 39.7 22.5Q42.2 23.1 44.7 24.7Q46.5 25.8 48.8 27.8Q49.2 28 49.7 28.7L50 29.1Q55 25.3 57.8 23.7Q61 21.6 64.1 22.5Q66.4 23 67.8 24.9Q69.1 26.9 69.4 30V35Q69.4 36 68.9 38Q68.6 39.3 68.4 40Q71.2 40.9 73.8 42.1Q76.3 43.4 77.4 44.2Q79.3 45.5 80.4 47.1Q81.5 48.8 81.5 50.6Q81.5 52.4 80.4 54Q79.3 55.7 77.4 57Q76.2 57.8 73.7 59.1Q71.9 59.4 68.7 60.6ZM50.6 60.3Q51.1 60.3 52.2 60.2Q53.7 60 54.4 60Q55.7 60 56.6 58.7Q59.7 53.7 60.9 50.9Q61.2 50.5 61.2 49.9Q61.2 49.3 60.9 49.1Q59.4 46.2 56.2 41.3Q55.8 40.3 54.7 40.3Q49.4 40.3 46.6 40Q44.1 40 42.8 42.2Q41.6 44.1 40.9 45.3L39.5 47.9Q38.6 49.2 38.5 49.8Q38.3 50.3 38.5 50.8Q38.6 51.4 39.5 52.8L40.9 55.3L42.1 57.3Q43.1 58.9 43.5 59.3Q44.1 60 44.9 60.1Q45.5 60.2 47.4 60.2ZM32.5 57.8Q34.4 52.8 35.3 50.6V49.4L32.5 42.2Q26.9 43.9 23.8 46.2Q21.6 47.9 21.6 49.8Q21.6 51.8 23.8 53.4Q25.4 55.1 27.9 56.2Q29.4 56.9 32.5 57.8ZM67.8 41.9Q66.6 44.7 64.7 49.7L64.6 50Q64.5 50.3 64.7 50.3Q66.6 55.3 67.8 58.4Q69 57.8 71.5 56.5Q74.8 55 76.2 54.1Q78.8 52.4 78.8 50.3Q78.8 48.2 76.3 46.6Q74.6 45.1 70.8 43.3Q68.7 42.4 67.8 41.9ZM34.4 38.7Q39.4 38.2 42.2 37.5Q42.4 37.5 42.6 37.3L42.8 37.2Q44.6 34.7 47.8 30.9Q45.3 28.8 44 27.8Q41.8 26.1 39.7 25.3Q37.1 24.4 35.5 25.3Q33.9 26.3 33.4 29.1Q33.2 31 33.5 33.5Q33.7 35 34.3 38.2ZM65.6 38.7Q65.6 38.6 65.8 38.1Q65.9 37.7 65.9 37.5Q66.6 34.4 66.6 32.7Q66.8 29.9 65.9 27.8Q65.5 26.2 64.4 25.5Q63.3 24.8 61.9 25Q59.4 25.4 57 27Q55.5 27.9 52.9 30.3L52.2 30.9Q53.8 33.1 56.9 36.9L57.8 37.8L65.6 38.8ZM34.4 61.2Q34.3 61.8 34.1 62.9Q33.5 65.7 33.4 67Q33.2 69.3 33.8 71.3Q34.2 73.6 35.8 74.5Q37.3 75.4 39.7 74.7Q41.7 74.1 43.8 72.7Q45 71.8 47.3 69.8L48.1 69.1Q46.3 66.6 43.1 62.8Q42.5 62.2 42.2 62.2Q38.6 62.2 34.4 61.2ZM51.9 69.1Q53.2 70.8 55.7 72.6Q58 74.3 60 75Q65 76.5 65.9 71.6Q66.3 69.4 66.1 66.8Q66 65.2 65.4 62L65.3 61.6L63.3 61.8Q59.1 62.1 57.2 62.8Q56.3 63.3 55.5 64.2Q55 64.8 54.2 66Q53.5 67 53.2 67.5Q52.8 68.1 51.9 69.1ZM53.8 37.2Q53.1 36.4 51.9 35Q50.6 33.6 50 32.8L49.5 33.5Q47.6 35.9 46.3 37.2ZM53.8 62.8H46.6Q47.2 63.6 48.5 65Q49.7 66.4 50.3 67.2Q51 66.1 52.6 64.2ZM40.9 59.7Q40.5 59 39.7 57.6Q38 54.8 37.2 53.1L35.3 58.4Q37 59.1 40.9 59.7ZM62.8 53.1 59.1 59.7 64.7 58.7Q64.3 56.7 62.8 53.1ZM37.2 46.9 40.9 40.3 35.3 41.2 35.7 42.5Q36.4 45.4 37.2 46.9ZM59.1 40.3Q59.7 41.6 61 43.4Q62.2 45.3 62.8 46.6Q64.1 42.8 64.7 41.3Q62.3 41.2 59.1 40.3Z";
const CSS = "M32.2 72.8 34.7 60.3H26.9V53.7H36.3L37.8 45.9H29.7V39.4H39.4L41.9 27.2H50.6L48.1 39.4H56.9L59.4 27.2H68.1L65.6 39.4H73.4V45.9H64.4L62.5 53.7H70.6V60.3H61.3L58.8 72.8H50L52.5 60.3H43.8L41.3 72.8ZM53.8 53.8 55.3 45.9H46.6L45 53.8Z";
export const FileIcon = ({ file }: { file: string }) => <svg class="file-icon" viewBox="0 0 100 100" aria-hidden="true"><path d={file.endsWith(".css") ? CSS : REACT} /></svg>;
