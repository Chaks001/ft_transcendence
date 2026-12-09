/** Message d'erreur d'une demande refusée, ou rien. */
export default function ErrorMessage({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-xl border-[3px] border-ink bg-alert-500 px-3 py-2 font-semibold text-white">
      {error}
    </p>
  );
}
