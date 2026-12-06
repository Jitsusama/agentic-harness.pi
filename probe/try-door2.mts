const dir = process.argv[2];
const { reachesProduction } = await import(`./${dir}/lib/internal/secrets/room-ask-production.ts`);
const projects = [{ id: "prod-project", number: "123456789012" }];
const D = "gcloud projects delete prod-project";
for (const r of [
  ["bash", "-c", `cat <<EOF\n$(${D})\nEOF`],
  ["sh", "-c", `tee notes <<EOF\n\`${D}\`\nEOF`],
  ["bash", "-c", `cat <<'EOF'\n$(${D})\nEOF`],
  ["bash", "-c", `cat <<EOF\n\\$(${D})\nEOF`],
]) console.log(JSON.stringify(r).slice(0, 80).padEnd(82), "=>", reachesProduction(r, { projects }));
