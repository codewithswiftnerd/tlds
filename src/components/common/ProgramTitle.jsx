/** Program label (Royal Feast, Prayer Meeting…) next to the message title, without saying the same name twice. */
export default function ProgramTitle({ program, title, as: Tag = 'strong' }) {
  const p = (program || '').trim(), t = (title || '').trim();
  const same = !t || t.toLowerCase() === p.toLowerCase();
  return (
    <>
      {p && !same && <span className="tag program">{p}</span>}
      <Tag>{same ? p || t || 'Meeting' : t}</Tag>
    </>
  );
}
