#!/bin/sh
# Check the physical parent before even mktemp. A fixture without a bus would use the first one above it.
refuse() {
	printf '%s\n' "$1. Use a folder outside every project, in a shell outside the sandbox, e.g. export $2=\$(mktemp -d /var/tmp/claude-toolbox-XXXXXXXX)" >&2
	exit 2
}
d=$(realpath -e -- "$1" 2>/dev/null) && [ -d "$d" ] || refuse "Cannot resolve the scratch folder" "$2"
while :; do
	for file in "$d/.comm/config.json" "$d/.comm/bin/comm.mjs"; do
		if [ -e "$file" ] || [ -L "$file" ]; then refuse "Scratch folder inside a bus project" "$2"; fi
	done
	[ "$d" = / ] && break
	d=${d%/*}; d=${d:-/}
done
