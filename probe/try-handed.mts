for (const dir of process.argv.slice(2)) {
	const { handed } = await import(`./${dir}/lib/core/internal/guardian/cloud-script-words.ts`);
	console.log("==", dir);
	for (const text of ["cat <<EOF\nx \\\nEOF\necho '$1'\nEOF\necho '$1' \"$1\"\n", "cat <<EOF\n$1\nEO\\\nF\necho '$1' \"$1\"\n", "cat <<-EOF\n\tx \\\n\tEOF\n\t'$1'\n\tEOF\necho '$1'\n", "cat <<'EOF'\nx \\\nEOF\necho '$1' \"$1\"\n", "cat <<EOF\nx \\\\\nEOF\necho '$1' \"$1\"\n", "cat <<EOF\nx \\"])
		console.log(JSON.stringify(text), "=>", JSON.stringify(handed(text, ["w"])));
}
