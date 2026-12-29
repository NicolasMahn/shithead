import type { TableOptions } from '../../game/options';
import styles from './sheets.module.css';

/** The rules of this table. What it left out is not mentioned. */
export function Rules({ options }: { options: TableOptions }) {
  const { invisibleThree, lowerSeven, skippingEight, turningJack, throwingIn, openToWatchers } =
    options;
  return (
    <div className={styles.rules}>
      <p>
        Werde alle Karten los. Wer am Ende als Einziger noch welche hat, ist der <b>Shithead</b>.
        {openToWatchers && ' Wer raus ist, sieht beim Zuschauen alle Karten.'}
      </p>
      <h2>Vor dem Spiel</h2>
      <p>
        Jeder hat drei verdeckte Karten, drei offene darauf und drei auf der Hand. Tausche deine
        besten Karten nach vorne, die brauchst du am Schluss. Wer die niedrigste Karte auf der Hand
        hat, fängt an. Karten, die immer passen, zählen dabei nicht.
      </p>
      <h2>Legen</h2>
      <p>
        Leg eine Karte, die mindestens so hoch ist wie die oberste, oder mehrere gleiche auf einmal.
        Danach ziehst du auf drei Karten nach, solange der Nachziehstapel reicht. Wenn nichts passt,
        nimmst du den ganzen Stapel, und der Nächste ist dran.
      </p>
      <h2>Besondere Karten</h2>
      <dl className={styles.specials}>
        <dt>2</dt>
        <dd>Passt immer. Danach passt alles.</dd>
        {invisibleThree && (
          <>
            <dt>3</dt>
            <dd>Passt immer und ist unsichtbar. Es zählt die Karte darunter.</dd>
          </>
        )}
        {lowerSeven && (
          <>
            <dt>7</dt>
            <dd>Danach passt nur eine 7 oder niedriger.</dd>
          </>
        )}
        {skippingEight && (
          <>
            <dt>8</dt>
            <dd>
              Der Nächste setzt aus, bei zwei Achten die nächsten zwei.
              {invisibleThree &&
                ' Wer eine 3 darauf legt, lässt wieder den Nächsten aussetzen, bei zwei Dreien die nächsten zwei.'}
            </dd>
          </>
        )}
        <dt>10</dt>
        <dd>Passt immer und verbrennt den Stapel. Du bist noch mal dran.</dd>
        {turningJack && (
          <>
            <dt>B</dt>
            <dd>Die Richtung dreht sich um.</dd>
          </>
        )}
      </dl>
      <h2>Bomben</h2>
      <p>
        Vier gleiche Karten sind eine Bombe. Der Stapel verbrennt, und wer die letzte gelegt hat,
        ist noch mal dran. Vier auf einmal passen auf alles. Gleiche Karten oben auf dem Stapel
        zählen mit. Für eine Bombe darfst du auch deine offenen Karten nutzen, selbst wenn du noch
        Karten auf der Hand hast.
        {throwingIn && ' Eine Bombe darfst du jederzeit werfen, auch wenn du nicht dran bist.'}
      </p>
      <h2>Das Ende</h2>
      <p>
        Sind Hand und Nachziehstapel leer, spielst du deine offenen Karten, danach die verdeckten,
        eine nach der anderen und ohne sie vorher anzusehen. Hast du offen die gleiche Karte wie
        zuletzt auf der Hand, darfst du beide zusammen legen. Dauert eine Runde sehr lange,
        verbrennt der Stapel, statt dass ihn jemand nehmen muss.
      </p>
    </div>
  );
}
