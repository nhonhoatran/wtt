/** Bot trap: hidden from users and assistive tech; the server rejects submissions that fill it. */
export function HoneypotField() {
  return (
    <div aria-hidden="true" className="visually-hidden">
      <label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
    </div>
  );
}
