#!/usr/bin/env python3
"""Collect the authenticated author's timeline or send verified items to Everme's private receivers."""
import argparse
from collections import Counter
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
from urllib import error, parse, request


def need(condition, message):
    if not condition:
        raise ValueError(message)


def private_json(path, value):
    path = Path(path)
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, mode="w", encoding="utf-8", delete=False) as out:
        json.dump(value, out, ensure_ascii=False, indent=2)
        out.write("\n")
    os.replace(out.name, path)


def handle(value):
    name = str(value or "").removeprefix("@").lower()
    need(re.fullmatch(r"[a-z0-9_]{1,15}", name), "需要真实的 X 账号名")
    return name


def source_id(value):
    need(isinstance(value, str) and re.fullmatch(r"[1-9][0-9]{0,19}", value), "X 帖子编号必须是十进制字符串")
    need(int(value) <= (1 << 64) - 1, "原帖编号超出范围")
    return value


def publication(value):
    need(isinstance(value, str), "缺少原始发布时间")
    date = datetime.fromisoformat(value.replace("Z", "+00:00"))
    need(date.utcoffset() is not None, "发布时间必须带时区")
    return date.astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def prepare(item, account):
    need(handle(item.get("author")) == account, "作者与选定账户不一致")
    key = source_id(item.get("id"))
    source = {"url": f"https://x.com/{account}/status/{key}", "published_at": publication(item.get("created_at"))}
    if item.get("original_id"):
        source["original_id"] = source_id(item["original_id"])
        need(int(source["original_id"]) <= int(key), "原始版本编号超过当前版本")
    body = item.get("text")
    need(isinstance(body, str) and "\0" not in body and len(body.encode()) <= 512 * 1024, f"{key} 正文无效")
    if item.get("kind") == "document":
        title = item.get("title")
        need(isinstance(title, str) and 0 < len(title.strip()) <= 300 and body.strip(), "文章缺少标题或全文")
        return "/everme/documents", {"title": title, "format": "markdown", "content": body, "x_source": source}
    need(item.get("kind") == "update", "内容类型必须是 update 或 document")
    links = item.get("references", [])
    need(isinstance(links, list) and len(links) <= 32, "附件列表无效")
    for link in links:
        need(isinstance(link, dict) and isinstance(link.get("url"), str) and isinstance(link.get("title"), str) and link["title"].strip(), "附件需要标题和地址")
        url = parse.urlsplit(link["url"])
        need(url.scheme == "https" and url.hostname and not (url.username or url.password) and not any(ord(c)<32 for c in link["url"]), "附件需要 HTTPS 地址")
    need(body.strip() or links, f"{key} 缺少正文、图片或引用")
    payload = {"content": body, "x_source": source}
    if links:
        first, *rest = links
        meta = {"title": first["title"], "site": "X"}
        if rest:
            meta["links"] = [{"title": x["title"], "url": x["url"]} for x in rest]
        payload["ref"] = {"type": "link", "url": first["url"], "json": meta}
    return "/api/admin/thoughts/import", payload


class NoRedirect(request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def json_http(opener, base, path, payload, token=None):
    headers = {"Content-Type": "application/json", "Accept": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = request.Request(base+path, data=json.dumps(payload, ensure_ascii=False).encode(), headers=headers, method="POST")
    try:
        with opener.open(req, timeout=35) as response:
            return json.load(response)
    except error.HTTPError as exc:
        raise ValueError(f"Everme {path} 返回 HTTP {exc.code}。请检查站点版本、访问权限和提交字段。") from None


def connection(args):
    base = args.site.rstrip("/")
    url = parse.urlsplit(base)
    local = url.hostname in {"127.0.0.1", "localhost", "::1"}
    need(url.hostname and (url.scheme == "https" or (local and url.scheme == "http")) and not
         (url.username or url.password or url.query or url.path or url.fragment), "站点须为 HTTPS 根地址或本机 HTTP 根地址")
    env = os.environ
    token = env.get("KOIMSURAI_ADMIN_TOKEN")
    opener = request.build_opener(NoRedirect())
    if not token:
        username, password = env.get("KOIMSURAI_ADMIN_USERNAME"), env.get("KOIMSURAI_ADMIN_PASSWORD")
        if local and args.project and not (username and password):
            settings = {}
            for line in (Path(args.project)/".env.backend").read_text().splitlines():
                key, sep, val = line.partition("=")
                if sep and key in ("ADMIN_USERNAME","ADMIN_PASSWORD"):
                    settings[key] = val.strip().strip("\"'")
            username = username or settings.get("ADMIN_USERNAME")
            password = password or settings.get("ADMIN_PASSWORD")
        need(username and password, "缺少该站点的站长授权；本机安装可传 --project，远端请使用明确指定的凭据")
        token = json_http(opener, base, "/api/auth/login", {"username":username,"password":password}).get("token")
    need(token, "没有取得站点授权")
    return opener, base, token


def send(args):
    account = handle(args.account)
    batch = json.loads(Path(args.input).read_text())
    need(handle(batch.get("account")) == account and isinstance(batch.get("items"),list), "批次与目标账号不一致")
    need(not batch.get("pending"), "仍有待补全的文章、附件或分页，先核实再上传")
    jobs = [(item, *prepare(item, account)) for item in batch["items"]]
    ids = [p["x_source"].get("original_id", item["id"]) for item, _, p in jobs]
    need(len(set(ids)) == len(ids), "批次包含重复的 X 原帖，请先合并编辑版本或文章卡片")
    if args.dry_run:
        print(json.dumps(dict(Counter(item["kind"] for item,_,_ in jobs)), ensure_ascii=False))
        return
    opener, base, token = connection(args)
    receipts = []
    try:
        for item, path, payload in jobs:
            result = json_http(opener, base, path, payload, token)
            if item["kind"] == "update":
                result = result.get("data", {})
            outcome = result.get("sync_result")
            need(outcome in {"created","updated","unchanged","removed","needs_review","kind_conflict"} and isinstance(result.get("id"),int), "缺少来源回执，立即停止。请使用支持私有 X 同步的 Everme")
            need(outcome not in {"created","updated"} or result.get("status") == "draft", "回执表明新导入并非私有草稿，立即停止")
            receipts.append({"x_id":item["id"],"kind":item["kind"],"id":result["id"],"status":result.get("status"),"result":outcome})
    finally:
        if args.report:
            private_json(args.report, {"account":account,"requested":len(jobs),"receipts":receipts})
        print(json.dumps({"received":len(receipts),"results":dict(Counter(r["result"] for r in receipts))},ensure_ascii=False))


def xget(path):
    result = subprocess.run(["xurl","--auth","oauth2",path],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=60,check=False)
    need(result.returncode==0,"xurl 读取失败。检查本机只读授权，或使用已登录的 X 页面")
    data = json.loads(result.stdout)
    need(not data.get("errors") and not data.get("error") and ("data" in data or data.get("meta",{}).get("result_count")==0), "X 未返回完整数据，不能推进进度")
    return data


def collect(args):
    account = handle(args.account)
    me = xget("/2/users/me")["data"]
    need(handle(me.get("username")) == account, "当前 xurl 账号与选定账号不同")
    fields = {"exclude":"retweets","max_results":100,"tweet.fields":"id,author_id,created_at,text,note_tweet,article,attachments,referenced_tweets,edit_history_tweet_ids"}
    if args.since_id:
        fields["since_id"] = source_id(args.since_id)
    items, pending, seen_pages, seen_ids = [], [], set(), set()
    while True:
        page = xget(f"/2/users/{source_id(me['id'])}/tweets?"+parse.urlencode(fields))
        for row in page.get("data",[]):
            need(row.get("author_id")==me["id"], "作者与认证账号不符")
            key = source_id(row["id"])
            versions = row.get("edit_history_tweet_ids") or [key]
            original = source_id(versions[0])
            if original in seen_ids:
                continue
            seen_ids.add(original)
            references = row.get("referenced_tweets",[])
            if any(r["type"]=="retweeted" for r in references):
                continue
            source = {"id":key,"author":account,"original_id":original,"created_at":row["created_at"]}
            text = (row.get("note_tweet") or {}).get("text") or row.get("text","")
            if ("article" in row or row.get("attachments") or len(versions)>1 or not text or
                any(r["type"]=="quoted" for r in references) or re.fullmatch(r"https://t\.co/\S+",text.strip())):
                pending.append({**source,"url":f"https://x.com/{account}/status/{key}","reason":"请在 X 详情核对文章全文、附件、引用或最初版本"})
            else:
                items.append({**source,"kind":"update","text":text})
        cursor=page.get("meta",{}).get("next_token")
        if not cursor:
            break
        need(cursor not in seen_pages, "X 返回了重复游标，本次采集未完成")
        seen_pages.add(cursor)
        fields["pagination_token"]=cursor
    private_json(args.output,{"account":account,"items":items,"pending":pending})
    print(json.dumps({"complete_items":len(items),"pending":len(pending)}))


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    sub=parser.add_subparsers(dest="command",required=True)
    collect_cmd=sub.add_parser("collect")
    collect_cmd.add_argument("--account",required=True)
    collect_cmd.add_argument("--output",required=True)
    collect_cmd.add_argument("--since-id")
    push=sub.add_parser("import")
    push.add_argument("input")
    push.add_argument("--account",required=True)
    push.add_argument("--site",default=os.environ.get("KOIMSURAI_API_URL","http://127.0.0.1:14998"))
    push.add_argument("--project",help="本机 Everme 项目目录，仅用于本机站点凭据")
    push.add_argument("--report")
    push.add_argument("--dry-run",action="store_true")
    args=parser.parse_args()
    (collect if args.command=="collect" else send)(args)


if __name__=="__main__":
    try:
        main()
    except (ValueError, OSError, KeyError, subprocess.TimeoutExpired) as exc:
        print(f"同步中止：{exc}",file=sys.stderr)
        sys.exit(1)
