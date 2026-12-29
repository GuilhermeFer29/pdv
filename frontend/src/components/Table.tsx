import type { ReactNode } from 'react';

type Column<Row> = { header: string; cell: (row: Row) => ReactNode; numeric?: boolean };

type Props<Row> = {
  label: string;
  /** The first one names the row, such as the name of the product. */
  columns: readonly [Column<Row>, ...Column<Row>[]];
  rows: readonly Row[];
  rowKey: (row: Row) => string | number;
  /** Without it the table is only for reading: nothing in it takes a touch or the focus. */
  onOpen?: (row: Row) => void;
  /** What a person reads when there are no rows: what is missing and how to start. */
  empty: string;
};

/**
 * A list of records: text at the left, numbers at the right. A touch anywhere in a row opens its record.
 * What opens it is one button, around the first cell, whose touch area is stretched over the row: the keyboard stops once in each row and a screen reader hears only that name. So no other cell can have a button of its own.
 */
export function Table<Row>({ label, columns, rows, rowKey, onOpen, empty }: Props<Row>) {
  if (rows.length === 0) return <p className="t-body text-text-muted">{empty}</p>;
  const [first, ...others] = columns;
  return (
    // An endless name breaks inside its cell, so the numbers stay on the screen, and a name always has room for some twenty characters, so a common name stays in one line. If the columns do not fit, as in a phone, the table scrolls in its own space: `contain-inline-size` keeps it from stretching the screen around it. The room at the bottom is for the focus outline of the last row.
    <div className="overflow-x-auto pb-xs contain-inline-size">
      <table aria-label={label} className="w-full border-separate border-spacing-0">
        <thead>
          <tr className="*:border-b *:border-border">
            {columns.map(({ header, numeric }) => <th key={header} scope="col" className={`px-md py-sm t-label text-text-muted ${numeric ? 'text-right' : 'text-left'}`}>{header}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            // 56 px is the height of `table-row` in DESIGN.md. The theme has no class for it. A name of many lines makes the row grow. The line below it belongs to the cells: Firefox does not draw the one of a row that is `relative`.
            <tr key={rowKey(row)} className={`relative h-[56px] bg-surface t-body text-text *:border-b *:border-border ${onOpen ? 'active:bg-highlight' : ''}`}>
              <th scope="row" className="px-md text-left t-body">
                {onOpen ? <button type="button" onClick={() => onOpen(row)} className="min-h-touch min-w-[20ch] text-left wrap-anywhere after:absolute after:inset-0">{first.cell(row)}</button> : <span className="inline-block min-w-[20ch] wrap-anywhere">{first.cell(row)}</span>}
              </th>
              {others.map(({ header, cell, numeric }) => <td key={header} className={`px-md ${numeric ? 'text-right t-number' : ''}`}>{cell(row)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
