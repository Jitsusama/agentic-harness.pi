const dir = process.argv[2];
const { refusedUnseen } = await import(`./${dir}/lib/internal/secrets/room-ask-command.ts`);
const judged = { projects: [{ id: "prod-project", number: "123456789012" }] } as never;
const D = "gcloud projects delete prod-project";
for (const r of [
  ["bash", "-c", `cat <<EOF\n$(${D})\nEOF`],
  ["bash", "-c", `cat <<EOF\n\`${D}\`\nEOF`],
  ["bash", "-c", `cat <<'EOF'\n$(${D})\nEOF`],
  ["bash", "-c", `cat <<EOF\n$(gcloud projects describe prod-project)\nEOF`],
  ["bash", "-c", `cat <<EOF\nnote\nEOF`],
  ["sh", "-c", `tee out <<EOF\n\${ ${D}; }\nEOF`],
  ["bash", "-c", `echo "$(${D})"`],
  ["bash", "-c", `cat <<EOF\n$(echo hi)\nEOF`],
]) { const u = refusedUnseen(r, judged, "SECRET") as any; console.log(JSON.stringify(r).slice(0,90).padEnd(92), "=>", JSON.stringify(u)?.slice(0, 200)); }
