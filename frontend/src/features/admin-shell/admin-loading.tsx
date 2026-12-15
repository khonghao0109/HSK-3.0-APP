/** Skeleton of an admin list page (mẫu admin/state-loading.html). */
export function AdminLoading() {
  return (
    <div className="adm-page-stack" role="status" aria-busy="true">
      <h1 className="sr-only">Đang tải nội dung</h1>
      <div className="adm-skeleton adm-skeleton--title" />
      <div className="adm-skeleton adm-skeleton--filters" />
      <div className="adm-card adm-panel">
        {Array.from({ length: 6 }, (_, index) => (
          <div className="adm-skeleton adm-skeleton--row" key={index} />
        ))}
      </div>
    </div>
  );
}
