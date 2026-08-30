const ESC = "\u001b[";

// Colour only when the stream is a TTY — piping this into a file or a CI log
// should not fill it with escape codes.
const enabled = process.stdout.isTTY && !process.env.NO_COLOR;
const wrap = (code) => (text) =>
  enabled ? `${ESC}${code}m${text}${ESC}0m` : text;

export const bold = wrap("1");
export const dim = wrap("2");
export const green = wrap("32");
export const yellow = wrap("33");
export const cyan = wrap("36");
export const red = wrap("31");

export const step = (message) => console.log(`${cyan("›")} ${message}`);
export const done = (message) => console.log(`${green("✔")} ${message}`);
export const warn = (message) => console.log(`${yellow("!")} ${message}`);
export const info = (message) => console.log(dim(`  ${message}`));

/** Print the failure in a form the user can act on, then leave. */
export const fail = (message, hint) => {
  console.error(`\n${red("✖")} ${message}`);
  if (hint) console.error(dim(`  ${hint}`));
  console.error("");
  process.exit(1);
};
