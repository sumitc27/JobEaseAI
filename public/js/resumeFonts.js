// Shared by the live editor, the offline .tex download and the server compiler.
export const DEFAULT_RESUME_FONT = 'computer-modern';
export const FONT_PACKAGES = Object.freeze({
  [DEFAULT_RESUME_FONT]: '\\usepackage[T1]{fontenc}\n\\usepackage{lmodern}',
  lmodern: '\\usepackage{lmodern}',
  charter: '\\usepackage{charter}',
  ebgaramond: '\\usepackage{ebgaramond}',
  librebaskerville: '\\usepackage{librebaskerville}',
  palatino: '\\usepackage{mathpazo}',
  times: '\\usepackage{newtxtext}',
  sourcesanspro: '\\usepackage[default]{sourcesanspro}',
  inter: '\\usepackage[default]{inter}',
  lato: '\\usepackage[default]{lato}',
  roboto: '\\usepackage[default]{roboto}'
});

export function resolveResumeFont(font) {
  return Object.hasOwn(FONT_PACKAGES, font) ? font : DEFAULT_RESUME_FONT;
}

export function latexSectionShape(font) {
  return resolveResumeFont(font) === DEFAULT_RESUME_FONT ? '\\scshape' : '\\bfseries';
}
