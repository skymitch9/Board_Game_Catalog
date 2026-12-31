import { api } from '../api';
import { useAsync } from '../hooks';
import { ErrorBox, Spinner } from '../components/ui';

/**
 * Take the collection away with you.
 *
 * `docs/DESIGN.md` §9 names "D1 is the only copy of your data" as the standing
 * risk, and these two files are the whole answer to it. They used to be a pair
 * of bare links tucked into the collection page's result count — beside "806
 * entries · 171 games", where the one thing on the screen that protects you
 * against losing everything read as a footnote about paging.
 *
 * **One entry in the top bar, and the choice of format made here.** The bar is
 * for places rather than actions, and a screen naming two formats and saying
 * what each is for is a place; a button that silently downloads one of them
 * would have to pick, and the two are not interchangeable. Two taps either way.
 *
 * There is nothing to configure and nothing to wait for: both routes are plain
 * `GET`s that stream the whole catalog, so these are ordinary download anchors
 * rather than anything this app has to manage.
 */
export function ExportPage() {
  const [meta] = useAsync(() => api.meta(), []);

  if (meta.state === 'loading') return <Spinner />;
  if (meta.state === 'error') return <ErrorBox error={meta.error} what="Couldn't load" />;

  // An export of nothing is a file that proves nothing. Say so rather than
  // handing over an empty spreadsheet.
  const empty = meta.data.stats.totalItems === 0;

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Export</h1>
          {empty && <p className="subtitle">Nothing to export yet</p>}
        </div>
      </header>

      {!empty && (
        <>
          <section className="card export-option">
            <div className="grow">
              {/* The brackets are the only thing stopping this file being
                  kept as the backup. */}
              <h2>Spreadsheet (not a backup)</h2>
            </div>
            {/* A plain anchor, not a Link: the router must not intercept it, and
                `download` is what turns a response into a file rather than a
                page the browser tries to render. */}
            <a className="btn btn-primary" href="/api/export.csv" download>
              Download CSV
            </a>
          </section>

          <section className="card export-option">
            <div className="grow">
              <h2>Backup</h2>
              {/* Owner decision 20 (2026-12-31): stays until the file holds
                  item_relations and item_aliases too, then goes. */}
              <p className="muted small">
                Not everything: links between games and other names are missing.
              </p>
            </div>
            <a className="btn" href="/api/export.json" download>
              Download JSON
            </a>
          </section>
        </>
      )}
    </>
  );
}
