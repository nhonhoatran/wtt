import { tieOrderLine } from '../results/tie-rubber-labels';
import styles from './match-sheets-print.module.css';

export interface SheetRubber {
  number: number;
  /** "A – X", "BC – YZ", or "Đôi" for the free pair. */
  label: string;
}

interface TieSheetRubbersProps {
  rubbers: SheetRubber[];
  /** Games per rubber (the sub-event's match format). */
  bestOf: number;
  side1: { name: string; club: string };
  side2: { name: string; club: string };
  /** The teams draw lots for A-B-C at the table: the sheet leaves boxes for the result. */
  abcPending?: boolean;
}

/** A team as the singles sheet heads its columns: the name, then the club when there is one. */
const teamText = (side: TieSheetRubbersProps['side1']) => (
  <>
    <strong>{side.name}</strong>
    {side.club && ` (${side.club})`}
  </>
);

/** The score grid of a team tie sheet: one row per rubber with blank game cells and the winner, and the line for both orders of play. */
export function TieSheetRubbers({ rubbers, bestOf, side1, side2, abcPending = false }: TieSheetRubbersProps) {
  const games = Array.from({ length: bestOf }, (_, index) => index + 1);
  return (
    <>
      <p className={styles.sheetNote}>
        {teamText(side1)} – {teamText(side2)}
      </p>
      {abcPending && (
        <p className={styles.sheetNote}>
          Bên A-B-C: ☐ {side1.name} / ☐ {side2.name}
        </p>
      )}
      <p className={styles.sheetNote}>{tieOrderLine(rubbers)}</p>
      <table>
        <thead>
          <tr>
            <th scope="col">Trận</th>
            <th scope="col">Thứ tự</th>
            {games.map((number) => (
              <th key={number} scope="col">{`Ván ${number}`}</th>
            ))}
            <th scope="col">Thắng</th>
          </tr>
        </thead>
        <tbody>
          {rubbers.map((rubber) => (
            <tr key={rubber.number}>
              <th scope="row">{`Trận ${rubber.number}`}</th>
              <td>{rubber.label}</td>
              {games.map((number) => (
                <td key={number} />
              ))}
              <td />
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
