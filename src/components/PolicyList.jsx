export function PolicyList({ policies }) {
  return <div className="policies">{policies.map(policy => <details key={policy.id}>
    <summary>{policy.tipo === 'privacidad' ? 'Política de privacidad' : 'Términos de uso'} · {policy.version}</summary>
    <p>{policy.contenido}</p>
  </details>)}</div>
}
