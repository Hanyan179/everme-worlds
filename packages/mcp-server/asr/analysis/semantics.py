"""Offline semantic classification. A small fixed vocabulary prevents tag sprawl."""

import re

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

# Each label has a description for semantic comparison and high-precision
# anchors. An unrelated recording need not receive any of these labels.
SCENES = {
    "meeting": (
        "团队项目例会，讨论进度、方案、分工和风险",
        r"会议|开会|周会|例会|评审会|项目进度|项目进展|分工|汇报一下",
    ),
    "interview": (
        "采访嘉宾，主持人提出问题，对方分享经历并回答",
        r"访谈|采访|嘉宾|请问您|欢迎来到|做个自我介绍|面试",
    ),
    "lesson": (
        "老师上课讲解知识，学生提问并学习课程",
        r"同学们|这节课|上课|下课|课后作业|本节课|讲解一下",
    ),
    "memo": (
        "一个人随手记录今天的想法、灵感和生活日记",
        r"记一下|记录一下|记下来|备忘|日记|我的想法|灵感|今天我",
    ),
    "conversation": (
        "朋友和家人之间的日常聊天、约饭和出行",
        r"吃饭|吃什么|去哪儿|怎么过|散步|见面|有空吗|好久不见",
    ),
}
TOPICS = {
    "project": (
        "项目进度、里程碑、交付时间、汇报进展",
        r"项目|进度|里程碑|交付|进展|排期",
    ),
    "product": (
        "产品需求、用户体验、产品设计和原型设计",
        r"产品需求|需求分析|原型|用户体验|产品设计|交互设计|需求讨论",
    ),
    "engineering": (
        "软件开发、代码、接口、后端、修复程序漏洞和版本测试",
        r"开发|接口|代码|测试|上线|修复|后端|数据库|程序|模块|软件|版本",
    ),
    "study": (
        "读书、学习课程、复习考试、整理知识",
        r"读书|看书|学习|上课|课本|复习|考试|课程|一本书|图书馆|知识",
    ),
    "travel": (
        "旅行计划、出差、游玩景点和行程",
        r"旅行|旅游|出差|出游|游玩|行程|景点|机场|酒店|车票|机票",
    ),
    "exercise": (
        "户外运动、跑步、骑行、健身锻炼",
        r"跑步|骑行|健身|锻炼|徒步|马拉松|训练",
    ),
    "planning": (
        "计划下一步要做的事情，明确负责人和截止时间",
        r"计划|安排|负责|待办|下一步|截止|之前完成|跟进",
    ),
}
ROLES = {
    "host": (
        "主持人开场，安排议程，邀请其他人发言",
        r"我来主持|我是主持人|欢迎大家|接下来请|下面请|先过一下|开始今天的会议",
    ),
    "presenter": (
        "汇报人说明工作进展和项目完成情况",
        r"我来汇报|我汇报|我负责|上周完成|我这边|我们已经完成",
    ),
    "questioner": (
        "提问者询问对方的观点和经历",
        r"请问|您觉得|你认为|能否|怎么|如何|吗[？。]?$|为什么|什么时间|什么时候|有什么",
    ),
    "respondent": (
        "回答者回应别人的问题并说明情况",
        r"回答一下|我的回答|我认为|我觉得|我的经历|针对这个问题",
    ),
    "instructor": (
        "讲师讲授知识或指导同学完成练习",
        r"同学们|这节课|课后作业|今天讲|这道题",
    ),
}


class Classifier:
    def __init__(self, root):
        self.tokenizer = Tokenizer.from_file(str(root / "tokenizer.json"))
        self.tokenizer.enable_truncation(max_length=192)
        self.tokenizer.enable_padding()
        config = ort.SessionOptions()
        config.intra_op_num_threads = 2
        config.inter_op_num_threads = 1
        self.net = ort.InferenceSession(
            str(root / "semantic.onnx"),
            sess_options=config,
            providers=["CPUExecutionProvider"],
        )
        items = {**SCENES, **TOPICS, **ROLES}
        self.centers = dict(
            zip(items, self.encode([v[0] for v in items.values()]), strict=True)
        )

    def encode(self, texts):
        batch = self.tokenizer.encode_batch(texts)
        ids = np.array([e.ids for e in batch], dtype=np.int64)
        mask = np.array([e.attention_mask for e in batch], dtype=np.int64)
        vectors = self.net.run(
            None,
            {
                "input_ids": ids,
                "attention_mask": mask,
                "token_type_ids": np.zeros_like(ids),
            },
        )[0][:, 0]
        return vectors / np.maximum(
            np.linalg.norm(vectors, axis=1, keepdims=True), 1e-8
        )

    @staticmethod
    def excerpts(text):
        chunks = [text[i : i + 150] for i in range(0, len(text), 150)]
        if len(chunks) <= 12:
            return chunks
        return [chunks[int(j)] for j in np.linspace(0, len(chunks) - 1, 12)]

    def ranked(self, labels, text, vectors):
        scores = []
        for key, (_, pattern) in labels.items():
            evidence = len(set(re.findall(pattern, text)))
            closeness = float(np.max(vectors @ self.centers[key]))
            if (evidence and closeness >= 0.29) or (not evidence and closeness >= 0.73):
                scores.append((closeness + min(evidence, 4) * 0.12, key))
        return sorted(scores, reverse=True)

    def classify(self, segments):
        text = " ".join(s["text"] for s in segments).strip()
        who = sorted({s["speaker"] for s in segments if s["speaker"]})
        roles = {s: "unknown" for s in who}
        if len(text) < 4:
            return "unknown", [], roles
        vectors = self.encode(self.excerpts(text))
        scenes = self.ranked(SCENES, text, vectors)
        # Personal dictation is not an acceptable assigned context for a dialogue.
        candidates = [
            k
            for _, k in scenes
            if not (len(who) > 1 and k == "memo")
            and not (len(who) < 2 and k == "conversation")
        ]
        scene = candidates[0] if candidates else "unknown"
        topics = [k for _, k in self.ranked(TOPICS, text, vectors)[:4]]
        if len(who) == 1 and scene == "memo":
            roles[who[0]] = "narrator"
        else:
            for number in who:
                speech = " ".join(
                    s["text"]
                    for s in segments
                    if s["speaker"] == number and not s["overlap"]
                )
                if len(speech) < 5:
                    continue
                matches = self.ranked(
                    ROLES, speech, self.encode(self.excerpts(speech)[:4])
                )
                if matches:
                    roles[number] = matches[0][1]
                if re.search("我来主持|我是主持人", speech):
                    roles[number] = "host"
                elif re.search("我来汇报|我汇报", speech):
                    roles[number] = "presenter"
        return scene, topics, roles
