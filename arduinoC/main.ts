//% color="#008080" iconWidth=50 iconHeight=40
namespace K10WebServer {

    // =========================================================================
    // 1. 初始化 Web 服务器
    // =========================================================================
    //% block="初始化网页服务器 默认文件 [FILE] | 开启视频流 [VIDEO]" blockType="command"
    //% FILE.shadow="string" FILE.defl="index.html"
    //% VIDEO.shadow="dropdown" VIDEO.options="TRUE_FALSE" VIDEO.defl="true"
    export function init_webserver(parameter: any, block: any) {
        let file = parameter.FILE.code;
        let video = parameter.VIDEO.code.replace(/["']/g, ""); 

        Generator.addInclude("include_esp_http_server_h", "#include <esp_http_server.h>");
        Generator.addInclude("include_SD_h", "#include <SD.h>");
        Generator.addInclude("include_vector", "#include <vector>");
        if (video === "true") {
            Generator.addInclude("include_esp_camera_h", "#include <esp_camera.h>");
        }

        let coreCode = [
            "httpd_handle_t server = NULL;",
            "String k10_default_html = \"/index.html\";", 
            "typedef void (*route_cb_t)(httpd_req_t *req);",
            "struct CustomRoute { String path; route_cb_t callback; };",
            "std::vector<CustomRoute> custom_routes;",
            "",
            "// --- 全局轻量级 JSON 字典 ---",
            "std::vector<String> _k10_json_keys;",
            "std::vector<String> _k10_json_vals;",
            "void k10_set_data(String key, String val) {",
            "    for(size_t i=0; i<_k10_json_keys.size(); i++) {",
            "        if(_k10_json_keys[i] == key) { _k10_json_vals[i] = val; return; }",
            "    }",
            "    _k10_json_keys.push_back(key); _k10_json_vals.push_back(val);",
            "}",
            "String k10_get_data() {",
            "    String res = \"{\";",
            "    for(size_t i=0; i<_k10_json_keys.size(); i++) {",
            "        res += \"\\\"\" + _k10_json_keys[i] + \"\\\":\\\"\" + _k10_json_vals[i] + \"\\\"\";",
            "        if(i < _k10_json_keys.size() - 1) res += \",\";",
            "    }",
            "    res += \"}\";",
            "    return res;",
            "}",
            "void k10_clear_data() { _k10_json_keys.clear(); _k10_json_vals.clear(); }",
            "// ---------------------------",
            "",
            "void add_custom_route(String path, route_cb_t cb) {",
            "    custom_routes.push_back({path, cb});",
            "}",
            "",
            "String get_http_param(httpd_req_t *req, const char* key) {",
            "    char buf[256];",
            "    if (httpd_req_get_url_query_str(req, buf, sizeof(buf)) == ESP_OK) {",
            "        char val[128];",
            "        if (httpd_query_key_value(buf, key, val, sizeof(val)) == ESP_OK) return String(val);",
            "    }",
            "    return \"\";",
            "}",
            "",
            "esp_err_t master_sd_handler(httpd_req_t *req) {",
            "    String path = String(req->uri);",
            "    int queryIndex = path.indexOf('?');",
            "    if (queryIndex != -1) path = path.substring(0, queryIndex);",
            "    if (path == \"/\" || path == \"\") path = k10_default_html;",
            "",
            "    for(auto &route : custom_routes) {",
            "        if(path == route.path) {",
            "            route.callback(req);",
            "            return ESP_OK;",
            "        }",
            "    }",
            "",
            "    if (!SD.exists(path)) { httpd_resp_send_404(req); return ESP_FAIL; }",
            "    File file = SD.open(path, FILE_READ);",
            "    if (!file || file.isDirectory()) { httpd_resp_send_500(req); return ESP_FAIL; }",
            "",
            "    if (path.endsWith(\".html\")) httpd_resp_set_type(req, \"text/html; charset=utf-8\");",
            "    else if (path.endsWith(\".css\")) httpd_resp_set_type(req, \"text/css\");",
            "    else if (path.endsWith(\".js\")) httpd_resp_set_type(req, \"application/javascript\");",
            "    else if (path.endsWith(\".png\")) httpd_resp_set_type(req, \"image/png\");",
            "    else if (path.endsWith(\".jpg\")) httpd_resp_set_type(req, \"image/jpeg\");",
            "    else httpd_resp_set_type(req, \"text/plain\");",
            "",
            "    char buffer[1024]; size_t bytesRead;",
            "    while (file.available()) {",
            "        bytesRead = file.read((uint8_t *)buffer, sizeof(buffer));",
            "        if (bytesRead > 0) {",
            "            if (httpd_resp_send_chunk(req, buffer, bytesRead) != ESP_OK) { file.close(); return ESP_FAIL; }",
            "        }",
            "    }",
            "    httpd_resp_send_chunk(req, NULL, 0); file.close(); return ESP_OK;",
            "}"
        ];

        if (video === "true") {
            coreCode = coreCode.concat([
                "",
                "esp_err_t capture_handler(httpd_req_t *req) {",
                "    camera_fb_t * fb = esp_camera_fb_get();",
                "    if (!fb) return ESP_FAIL;",
                "    httpd_resp_set_type(req, \"image/jpeg\"); esp_err_t res = ESP_OK;",
                "    if(fb->format != PIXFORMAT_JPEG){",
                "        uint8_t * buf = NULL; size_t buf_len = 0;",
                "        if(frame2jpg(fb, 80, &buf, &buf_len)){ res = httpd_resp_send(req, (const char *)buf, buf_len); free(buf); }",
                "        else res = ESP_FAIL;",
                "    } else res = httpd_resp_send(req, (const char *)fb->buf, fb->len);",
                "    esp_camera_fb_return(fb); return res;",
                "}"
            ]);
        }

        coreCode = coreCode.concat([
            "",
            "void start_k10_webserver() {",
            "    httpd_config_t config = HTTPD_DEFAULT_CONFIG();",
            "    config.uri_match_fn = httpd_uri_match_wildcard;",
            "    config.max_uri_handlers = 10;",
            "    if (httpd_start(&server, &config) == ESP_OK) {"
        ]);

        if (video === "true") {
            coreCode = coreCode.concat([
            "        httpd_uri_t uri_capture = { \"/capture\", HTTP_GET, capture_handler, NULL };",
            "        httpd_register_uri_handler(server, &uri_capture);"
            ]);
        }

        coreCode = coreCode.concat([
            "        httpd_uri_t uri_sd_files = { \"/*\", HTTP_GET, master_sd_handler, NULL };",
            "        httpd_register_uri_handler(server, &uri_sd_files);",
            "    }",
            "}"
        ]);

        Generator.addInclude("k10_web_core", coreCode.join("\n"), true);
        
        let hwInitCode = "delay(1000);\n\t";
        hwInitCode += "k10.initSDFile();\n";
        if (video === "true") {
            hwInitCode += "\tif (esp_camera_sensor_get() == NULL) {\n\t\tk10.initBgCamerImage();\n\t}\n\tk10.setBgCamerImage(false);";
        }
        Generator.addSetup("k10_hardware_protect_init", hwInitCode);

        Generator.addCode("k10_default_html = String(\"/\") + String(" + file + ");\n");
        Generator.addCode("start_k10_webserver();\n");
    }

    // =========================================================================
    // 2. 拦截前端请求 
    // =========================================================================
    //% block="当收到网页请求 [PATH] 时" blockType="hat"
    //% PATH.shadow="string" PATH.defl="led"
    export function on_web_request(parameter: any, block: any) {
        let rawPath = parameter.PATH.code;
        let cleanPath = rawPath.replace(/["']/g, "");
        let cPath = cleanPath;
        if (!cPath.startsWith("/")) {
            cPath = "/" + cPath;
        }
        let funcName = "route_cb_" + cleanPath.replace(/[^a-zA-Z0-9]/g, "_");

        Generator.addEvent(funcName, "void", funcName, "httpd_req_t *req", true);
        Generator.addSetup("reg_route_" + funcName, `add_custom_route("${cPath}", ${funcName});`);
    }

    // =========================================================================
    // 3. 获取前端参数
    // =========================================================================
    //% block="获取请求参数 键名[KEY]" blockType="reporter"
    //% KEY.shadow="string" KEY.defl="cmd"
    export function get_request_param(parameter: any, block: any) {
        let key = parameter.KEY.code;
        Generator.addCode(["get_http_param(req, " + key + ")", Generator.ORDER_UNARY_POSTFIX]);
    }

    // =========================================================================
    // 4. 回复网页请求 (最终发送动作)
    // =========================================================================
    //% block="回复网页请求 数据[DATA]" blockType="command"
    //% DATA.shadow="string" DATA.defl="OK"
    export function send_web_response(parameter: any, block: any) {
        let data = parameter.DATA.code;
        // 如果数据以 { 开头，我们就告诉浏览器这是 JSON，否则就当普通文本
        let code = `
    if (String(${data}).startsWith("{")) {
        httpd_resp_set_type(req, "application/json; charset=utf-8");
    } else {
        httpd_resp_set_type(req, "text/plain; charset=utf-8");
    }
    httpd_resp_send(req, String(${data}).c_str(), HTTPD_RESP_USE_STRLEN);
`;
        Generator.addCode(code);
    }

    // =========================================================================
    // 5. 更新待发送的字典数据 (Command)
    // =========================================================================
    //% block="更新数据 键[KEY] 值[VAL]" blockType="command"
    //% KEY.shadow="string" KEY.defl="temp"
    //% VAL.shadow="string" VAL.defl="25"
    export function set_json_data(parameter: any, block: any) {
        let key = parameter.KEY.code;
        let val = parameter.VAL.code;
        Generator.addCode(`k10_set_data(String(${key}), String(${val}));\n`);
    }

    // =========================================================================
    // 6. 获取打包好的 JSON (Reporter)
    // =========================================================================
    //% block="JSON数据" blockType="reporter"
    export function get_json_data(parameter: any, block: any) {
        Generator.addCode(["k10_get_data()", Generator.ORDER_UNARY_POSTFIX]);
    }

    // =========================================================================
    // 7. 清空字典数据 (Command) - 防止历史数据残留
    // =========================================================================
    //% block="清空数据" blockType="command"
    export function clear_json_data(parameter: any, block: any) {
        Generator.addCode(`k10_clear_data();\n`);
    }

}
