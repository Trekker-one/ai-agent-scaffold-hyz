#!/bin/sh
set -eu
: "${LANGCHAIN4J_API_KEY:?Set LANGCHAIN4J_API_KEY or run with scripts/with-env.sh}"

curl https://apis.itedus.cn/v1/chat/completions -H "Content-Type: application/json" -H "Authorization: Bearer ${LANGCHAIN4J_API_KEY}" -d '{
  "model": "gpt-4o",
  "messages": [
    {
      "role": "user",
      "content": "1+1"
    }
  ]
}'
