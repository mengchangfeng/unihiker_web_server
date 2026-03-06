//% color="#00695c" iconWidth=50 iconHeight=40
namespace EasyFlask {

    // --- 1. 超级初始化积木 (集成核心功能 + 启动服务) ---
    //% block="初始化网页服务器 端口 [PORT] 网页文件 [FILE] 开启视频流 [VIDEO]" blockType="command"
    //% PORT.shadow="number" PORT.defl="5000"
    //% FILE.shadow="string" FILE.defl="index.html"
    //% VIDEO.shadow="dropdown" VIDEO.options="TRUE_FALSE"
    export function flask_init_all(parameter: any, block: any) {
        let port = parameter.PORT.code;
        let file = parameter.FILE.code;
        let video = parameter.VIDEO.code;

        // 1. 引入库
        Generator.addImport(`from flask import Flask, Response, render_template, request, jsonify`);
        Generator.addImport(`import threading`);
        Generator.addImport(`import cv2`);
        Generator.addImport(`import time`);

        // 2. 初始化 App 和 全局变量
        Generator.addInit(`01_flask_app`, `app = Flask(__name__, static_folder='.', template_folder='.')
app.config['JSON_AS_ASCII'] = False
app.config['TEMPLATES_AUTO_RELOAD'] = True
app.jinja_env.auto_reload = True`);
        Generator.addInit(`02_iot_data`, `_iot_data = {}`);

        // 3. 注册首页路由
        Generator.addInit(`03_route_index`, `
@app.route('/')
def route_index():
    return render_template(${file})
        `);

        // 4. 注册视频流路由 (支持多并发)
        if (video == 'True') {
            Generator.addInit(`04_cam_thread`, `
class VideoCamera(object):
    def __init__(self):
        self.video = cv2.VideoCapture(0)
        self.video.set(3, 320)
        self.video.set(4, 240)
        self.lock = threading.Lock() # 线程安全
    
    def __del__(self):
        self.video.release()
    
    def get_frame(self):
        with self.lock:
            success, image = self.video.read()
        if success:
            ret, jpeg = cv2.imencode('.jpg', image)
            return jpeg.tobytes()
        return None

_global_camera = None

def get_camera():
    global _global_camera
    if _global_camera is None:
        _global_camera = VideoCamera()
    return _global_camera

def _gen_frames(camera):
    while True:
        frame = camera.get_frame()
        if frame is not None:
            yield (b'--frame\\r\\n'
                   b'Content-Type: image/jpeg\\r\\n\\r\\n' + frame + b'\\r\\n')
        else:
            time.sleep(0.1)

@app.route('/video_feed')
def route_video_feed():
    return Response(_gen_frames(get_camera()), mimetype='multipart/x-mixed-replace; boundary=frame')
            `);
        }

        // 5. 启动服务器线程 (原第二条积木的功能，直接在当前位置生成启动代码)
        Generator.addCode(`
def _flask_runner():
    app.run(host='0.0.0.0', port=${port}, debug=False)

_t = threading.Thread(target=_flask_runner)
_t.setDaemon(True)
_t.start()
print(f"Flask server started on port {${port}}")
        `);
    }


    // --- 2. 路由交互 ---

    //% block="收到网页指令 执行函数 [ID]" blockType="command"
    //% ID.shadow="string" ID.defl="control"
    export function bind_custom_api(parameter: any, block: any) {
        let raw_id = parameter.ID.code;
        // 去除字符串自带的引号，提取纯文本标识符
        let clean_id = raw_id.replace(/"/g, "").replace(/'/g, "");
        Generator.addCode(`app.add_url_rule('/${clean_id}', view_func=${clean_id}, methods=['GET', 'POST'])`);
    }


    // --- 3. 数据交互 ---

    //% block="返回 响应数据 [DATA]" blockType="command"
    //% DATA.shadow="normal" DATA.defl="_iot_data"
    export function return_response_data(parameter: any, block: any) {
        let data = parameter.DATA.code;
        // 核心修改点：利用 Python 代码动态判断
        // 如果填入的是字典(dict)或列表(list)（如 _iot_data），就转为 json；否则当作纯文本返回
        Generator.addCode(`return jsonify(${data}) if isinstance(${data}, (dict, list)) else str(${data})`);
    }

    //% block="获取请求参数 键名 [KEY]" blockType="reporter"
    //% KEY.shadow="string" KEY.defl="cmd"
    export function get_request_param(parameter: any, block: any) {
        let key = parameter.KEY.code;
        Generator.addCode(`request.values.get(${key})`);
    }


    // --- 4. 全局数据 ---

    //% block="更新共享数据 键 [KEY] 值 [VAL]" blockType="command"
    //% KEY.shadow="string" KEY.defl="temp"
    //% VAL.shadow="number" VAL.defl="25"
    export function update_shared_data(parameter: any, block: any) {
        let key = parameter.KEY.code;
        let val = parameter.VAL.code;
        Generator.addCode(`_iot_data[${key}] = ${val}`);
    }

    //% block="全局共享数据" blockType="reporter"
    export function get_global_dict(parameter: any, block: any) {
        Generator.addCode(`_iot_data`);
    }
    
}
