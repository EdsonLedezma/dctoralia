/** Keep text from patient names and references inert in spreadsheet apps. */
export function cashCutCsv(rows: (string | number)[][]) {
  return (
    "\uFEFF" +
    rows
      .map((row) =>
        row
          .map((cell) => {
            if (typeof cell === "number") return String(cell);
            const value = /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(cell)
              ? `'${cell}`
              : cell;
            return `"${value.replaceAll('"', '""')}"`;
          })
          .join(","),
      )
      .join("\r\n") +
    "\r\n"
  );
}
