# GitHub开源协作实践

## 本阶段必须实际操作

- Fork PI，clone个人Fork并配置只读`upstream`。
- 使用Branch、Code Search、Blame、History、Compare、Tag和Release定位设计演进。
- 阅读Issue Template、PR、Review、Actions和失败日志，不只停留在commit命令。
- 在CodePilot功能分支创建Draft PR，由CI执行`check`和`test`，再进行一次自审。

## 理解即可

Labels、Milestones、Discussions、CODEOWNERS、SECURITY、Dependabot、Projects、Release Notes。

## 暂不投入

Pages、Deployments、Packages和Sponsors与当前Harness学习目标无直接关系。

## PI贡献门槛

PI明确规定新贡献者的Issue与PR默认关闭。只有维护者在Issue中授予`lgtm`后才能提交PR。因此本阶段流程是：

```text
搜索重复Issue/PR -> 本地复现 -> 最小补丁 -> 定向测试
-> 用自己的语言准备Issue -> 获得lgtm -> 才提交上游PR
```

不得为了简历提交低质量Issue或把上游已有能力描述成个人实现。
