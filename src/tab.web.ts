/**
 * Nel browser gioca una scheda sola: due schede con la stessa identità si ruberebbero le carte.
 * Se l'altra è ferma alla schermata iniziale le si prende il posto senza chiedere niente.
 */
export async function claimTab(steal: boolean, lost: () => void): Promise<boolean> {
  if (!navigator.locks) return true;
  const hold = (how: LockOptions) =>
    new Promise<boolean>((ok) => {
      navigator.locks
        .request("shame-on-cards", how, (lock) => {
          ok(!!lock);
          return lock ? new Promise(() => {}) : undefined; // il posto si tiene finché la scheda resta aperta
        })
        .catch(lost);
    });
  if (steal || (await hold({ ifAvailable: true }))) return steal ? hold({ steal: true }) : true;
  let playing = false;
  try {
    playing = !!JSON.parse(localStorage.getItem("pg.me") ?? "null")?.code;
  } catch {}
  return playing ? false : hold({ steal: true });
}
