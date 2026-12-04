' 隐藏窗口启动守望者 (供登录自启/计划任务调用)
CreateObject("Wscript.Shell").Run "node """ & Replace(WScript.Arguments(0), """", """""") & """", 0, False
