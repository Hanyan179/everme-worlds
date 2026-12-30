# 从文档连到动态

示例使用合成编号。执行前要换成站长指定、在同一安装中读到的实际编号。

## 先查两个地点

用 `everme_read_private_place` 分别读取 `valley` 与 `coast`。如果文档尚未选入溪谷，用 `everme_plan_private_place` 检查下列增量。

```json
{"place":"valley","mode":"append","items":[{"kind":"document","id":7}]}
```

检查 `unavailable`、原顺序和差异。此时还没有写入。任一端未选入时，不要声称连接已建立。用户只要求方案时在此列出先决条件。

## 预演一条连接

两端均可用时，先用 `everme_read_private_connections` 核对现状，再把以下参数交给 `everme_plan_private_connections`。

```json
{
  "mode": "append",
  "links": [{
    "from": {"scene": "valley", "reference": {"kind": "document", "id": 7}},
    "to": {"scene": "coast", "reference": {"kind": "thought", "id": 12}},
    "caption": "海岸记录里的观察促成了这篇文档的结论"
  }]
}
```

反向的同一对端点也会被识别为同一连接。已有时先了解原说明。不要为了修改一句话而丢掉其他连接。

## 回读标准

预演只产生差异。经授权保存时使用预演对应的 `revision`，分别调用 `everme_save_private_place` 或 `everme_save_private_connections`。先核实选编，再保存连接。最后读回连接，确认两端、说明、版本及 `inactive`，并检查其他记录没有被移除。
