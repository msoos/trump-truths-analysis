# usage: jq -f filter.jq 2nd-presidency.json > 2nd-presidency-original.json
map(select(
  (.content // "")
  | (test("^\\s*RT\\b") | not)
    and (test("^\\s*@\\w+\\s") | not)  # "@name: quote" is an attribution, not a reply
    and (test("truthsocial\\.com/(@|users/)[^/\\s]+/(statuses/)?[0-9]+") | not)
    and (gsub("https?://\\S+"; "") | test("\\S"))
))
