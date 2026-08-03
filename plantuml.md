# osynic-cors 项目架构图

## C4 架构图 - 系统层次图

```plantuml
@startuml C4_System_Context
!include https://raw.githubusercontent.com/plantuml-stdlib/C4-PlantUML/master/C4_Context.puml

LAYOUT_WITH_LEGEND()

Person(user, "前端应用用户", "使用osu相关的web应用")
System(webapp, "Web应用", "osu相关的前端应用")
System(cors_proxy, "osynic-cors代理服务", "CORS代理服务\n(Deno Deploy)")
System(osu_api, "OSU API", "官方osu API服务\n(osu.ppy.sh)")

Rel(user, webapp, "使用")
Rel(webapp, cors_proxy, "发送请求到", "HTTPS/JSON")
Rel(cors_proxy, osu_api, "转发请求到", "HTTPS")
Rel(osu_api, cors_proxy, "返回响应", "JSON")
Rel(cors_proxy, webapp, "返回响应\n(带CORS头)", "HTTPS/JSON")

@enduml
```

## C4 架构图 - 容器层次图

```plantuml
@startuml C4_Container
!include https://raw.githubusercontent.com/plantuml-stdlib/C4-PlantUML/master/C4_Container.puml

LAYOUT_WITH_LEGEND()

Person(user, "前端应用", "osu相关的Web应用")

System_Boundary(cors_system, "osynic-cors 系统") {
    Container(proxy_handler, "HTTP请求处理器", "Deno Runtime", "处理HTTP请求\n执行CORS逻辑\n请求转发")
    Container(origin_checker, "Origin验证", "Deno Runtime", "检验请求源\n维护白名单")
    Container(request_forwarder, "请求转发器", "Deno Runtime", "构建转发请求\n复制请求头\n处理请求体")
    Container(response_handler, "响应处理器", "Deno Runtime", "添加CORS头\n处理响应体\n错误处理")
}

System_Boundary(external, "外部系统") {
    Container(osu_server, "OSU API服务器", "HTTP服务", "osu.ppy.sh/api\n处理业务逻辑\n存储数据")
}

Rel(user, proxy_handler, "发送HTTP请求", "HTTP/HTTPS")
Rel(proxy_handler, origin_checker, "验证Origin")
Rel(proxy_handler, request_forwarder, "准备转发请求")
Rel(request_forwarder, osu_server, "转发请求", "HTTP/HTTPS")
Rel(osu_server, response_handler, "返回响应")
Rel(response_handler, user, "返回CORS响应", "HTTP/HTTPS")

@enduml
```

## 序列图 - 请求流程

```plantuml
@startuml Request_Flow
participant "Web浏览器" as browser
participant "前端应用" as frontend
participant "osynic-cors\nDeno服务" as proxy
participant "OSU API\n(osu.ppy.sh)" as osu_api

browser ->> frontend: 1. 用户交互触发请求
frontend ->> proxy: 2. 发送CORS请求\n(如 GET /https://osu.ppy.sh/api/...)
activate proxy

proxy ->> proxy: 3. 解析请求URL\n提取目标URL
proxy ->> proxy: 4. 验证Origin\n检查白名单
proxy ->> proxy: 5. 检查是否是预检请求\n(OPTIONS方法)

alt 预检请求 (OPTIONS)
    proxy ->> frontend: 6a. 返回CORS头\n(204 No Content)
else 普通请求 (GET/POST/PUT/DELETE)
    proxy ->> proxy: 6b. 复制请求头\n(排除host, origin等)
    proxy ->> proxy: 7. 构建完整请求\n包含查询参数
    proxy ->> osu_api: 8. 转发请求到OSU API
    activate osu_api
    
    osu_api ->> osu_api: 9. 处理请求\n查询数据
    osu_api ->> proxy: 10. 返回响应\n(JSON数据)
    deactivate osu_api
    
    proxy ->> proxy: 11. 添加CORS头\nAccess-Control-Allow-Origin等
    proxy ->> proxy: 12. 复制响应体
    proxy ->> frontend: 13. 返回带CORS头的响应
end

deactivate proxy

frontend ->> browser: 14. 浏览器接受响应\n(由于有CORS头)
frontend ->> frontend: 15. 处理响应数据
browser ->> browser: 16. 更新UI

@enduml
```

## 类图 - 代码结构

```plantuml
@startuml Code_Structure

interface Request {
    method: string
    url: URL
    headers: Headers
    body?: Blob
}

interface Response {
    status: number
    headers: Headers
    body: string | Blob
}

class ProxyServer {
    PORT: number
    ALLOWED_ORIGINS: string[]
    
    -handleRequest(request: Request): Response
    -validateOrigin(origin: string): boolean
    -extractTargetURL(pathname: string): string
    -forwardRequest(targetURL: string, request: Request): Response
    -addCORSHeaders(response: Response, origin: string): Response
    -handlePreflight(origin: string): Response
}

class RequestValidator {
    -isValidURL(url: string): boolean
    -isAllowedOrigin(origin: string, allowed: string[]): boolean
    -isValidOSUPath(path: string): boolean
    -parsePathname(pathname: string): string
}

class ResponseProcessor {
    -addCORSHeaders(headers: Headers, origin: string): Headers
    -copyHeaders(sourceHeaders: Headers, excludeKeys: string[]): Headers
    -handleError(status: number, message: string): Response
}

ProxyServer --> Request : 接收
ProxyServer --> Response : 返回
ProxyServer --> RequestValidator : 使用
ProxyServer --> ResponseProcessor : 使用
RequestValidator --> Request : 验证
ResponseProcessor --> Response : 处理

@enduml
```

## 活动图 - 请求处理流程

```plantuml
@startuml Request_Processing
start
:接收HTTP请求;
:获取Origin信息;

if (ALLOWED_ORIGINS是否为*)则
    :allowOrigin = "*";
else
    if (Origin在白名单中?)则
        :allowOrigin = Origin;
    else
        :allowOrigin = "";
    endif
endif

:解析请求URL;
:提取pathname;

if (pathname是否为空?)则
    :返回400错误\n"请提供目标URL";
    stop
endif

if (deploy.ts?\nvalidate osu.ppy.sh)则
    if (pathname以https://osu.ppy.sh开头?)则
        :(继续处理);
    else
        :返回400错误\n"请提供正确的osu!api";
        stop
    endif
endif

:构造目标URL;
:添加查询参数;

if (请求方法是OPTIONS?)则
    :返回204\n(含CORS预检头);
    stop
else
    :复制请求头\n(排除特定头);
    :转发请求到OSU API;
    :等待API响应;
    :复制响应头;
    :添加CORS响应头;
    :返回完整响应;
    stop
endif

@enduml
```

## 部署架构图

```plantuml
@startuml Deployment
!include https://raw.githubusercontent.com/plantuml-stdlib/C4-PlantUML/master/C4_Deployment.puml

Deployment_Node(browser, "浏览器", "用户设备") {
    Container(spa, "Web应用(SPA)", "HTML/CSS/JavaScript")
}

Deployment_Node(deno_deploy, "Deno Deploy平台", "无服务器计算") {
    Container(proxy_service, "osynic-cors服务", "Deno Runtime")
}

Deployment_Node(osu_cloud, "osu!服务器", "云服务") {
    Container(api_service, "OSU API服务", "HTTP API")
}

Rel(spa, proxy_service, "HTTPS请求")
Rel(proxy_service, api_service, "HTTPS请求\n(转发)")
Rel(api_service, proxy_service, "响应")
Rel(proxy_service, spa, "HTTPS响应\n(带CORS头)")

@enduml
```

## 状态图 - 请求处理状态

```plantuml
@startuml Request_State
[*] --> 接收请求
接收请求 --> 提取信息: 解析URL和Origin
提取信息 --> 验证Origin: 检查ALLOWED_ORIGINS
验证Origin --> 验证URL: Origin有效
验证Origin --> 返回错误: Origin无效/空值

验证URL --> 检查预检: 路径格式正确
验证URL --> 返回错误: 路径格式错误

检查预检 --> 返回预检响应: OPTIONS请求
检查预检 --> 转发请求: 其他HTTP方法

返回预检响应 --> [*]
返回错误 --> [*]

转发请求 --> 等待响应: 发送到OSU API
等待响应 --> 处理响应: 接收API数据
处理响应 --> 添加CORS头: 构建响应头
添加CORS头 --> 返回响应: 发送给客户端
返回响应 --> [*]

@enduml
```

## 组件交互图 - 本地开发 vs Deno Deploy

```plantuml
@startuml Development_vs_Deployment
package "开发环境 (proxy_server.ts)" {
    component [本地HTTP服务器] as dev_server
    component [端口8000] as dev_port
    dev_server --> dev_port
}

package "Deno Deploy环境 (deploy.ts)" {
    component [.env配置] as env_file
    component [环境变量] as env_var
    component [WEBAPP_URLS白名单] as whitelist
    component [Deno Deploy服务] as deploy_server
    
    env_file --> whitelist
    env_var --> whitelist
    whitelist --> deploy_server
}

package "共用代码" {
    component [handleRequest] as handler
    component [CORS逻辑] as cors_logic
    component [请求转发] as forwarding
    
    handler --> cors_logic
    handler --> forwarding
}

dev_server --> handler
deploy_server --> handler

dev_port -.-> [客户端\n(localhost:5173)]
deploy_server -.-> [浏览器\n(internet)]

@enduml
```

---

## 项目关键流程总结

### 1. **CORS跨域解决方案**
   - 问题: 浏览器不允许直接访问跨域API
   - 解决: 通过代理服务器转发请求
   - 方式: 添加必要的CORS响应头

### 2. **两种部署方式**
   - **本地开发** (`proxy_server.ts`): 允许所有Origin(*)，运行在localhost:8000
   - **生产部署** (`deploy.ts`): 通过环境变量配置白名单，运行在Deno Deploy

### 3. **安全机制**
   - Origin白名单验证
   - OSU API URL验证(仅允许https://osu.ppy.sh)
   - 请求头过滤(排除host, origin等)

### 4. **HTTP方法支持**
   - GET, POST, PUT, DELETE: 转发请求并添加CORS头
   - OPTIONS: 处理CORS预检请求，立即返回204

### 5. **错误处理**
   - 400: 无效URL格式
   - 500: 代理过程中的错误
   - 所有错误响应都包含正确的CORS头
