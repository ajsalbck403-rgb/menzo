import AdminLayout from "../../layouts/AdminLayout";
import useAdmin from "../../hooks/useAdmin";

export default function AdminPlaceholder({ title, note }) {
  const { admin, error } = useAdmin();

  if (error) {
    return (
      <main className="adm-state">
        <p>{error}</p>
      </main>
    );
  }

  if (!admin) {
    return (
      <main className="adm-state">
        <p>Loading...</p>
      </main>
    );
  }

  return (
    <AdminLayout admin={admin}>
      <div className="adm-head">
        <div>
          <h1>{title}</h1>
        </div>
      </div>
      <div className="adm-empty">{note}</div>
    </AdminLayout>
  );
}
