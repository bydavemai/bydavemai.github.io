#!/bin/sh
# Review hot-take submissions (run from this folder; needs `npx wrangler login` once).
#   ./review.sh              list submissions waiting for approval
#   ./review.sh approve 12   publish submission 12
#   ./review.sh reject 12    delete submission 12
#   ./review.sh approved     list published submissions
set -e
cd "$(dirname "$0")"
db() { npx wrangler d1 execute hot-takes --remote --json --command "$1" 2>/dev/null; }
# Print query rows as "#id  date  text" lines
rows() {
    db "$1" | node -e '
        let s = ""; process.stdin.on("data", d => s += d).on("end", () => {
            const r = JSON.parse(s)[0].results;
            if (!r.length) return console.log("(none)");
            for (const t of r) console.log("#" + t.id + "  " + t.created_at.slice(0, 16) + "  " + t.text);
        });'
}

case "$1" in
    "")       rows "SELECT id, created_at, text FROM takes WHERE approved = 0 ORDER BY id" ;;
    approved) rows "SELECT id, created_at, text FROM takes WHERE approved = 1 ORDER BY id" ;;
    approve|reject)
        case "$2" in ''|*[!0-9]*) echo "Usage: ./review.sh $1 <id>"; exit 1 ;; esac
        if [ "$1" = approve ]; then db "UPDATE takes SET approved = 1 WHERE id = $2" >/dev/null; echo "Approved #$2"
        else db "DELETE FROM takes WHERE id = $2" >/dev/null; echo "Deleted #$2"; fi ;;
    *) sed -n '2,6p' "$0"; exit 1 ;;
esac
