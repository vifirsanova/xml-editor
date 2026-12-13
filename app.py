import os
import shutil
import xml.etree.ElementTree as ET
from flask import Flask, send_file, send_from_directory, request, jsonify, render_template

app = Flask(__name__)
BASE = os.path.dirname(os.path.abspath(__file__))
XML_PATH = os.path.join(BASE, 'story.xml')


@app.route('/')
def index():
    return render_template('index.html')


@app.route('/images/<path:filename>')
def serve_images(filename):
    return send_from_directory(os.path.join(BASE, 'images'), filename)


@app.route('/audio/<path:filename>')
def serve_audio(filename):
    return send_from_directory(os.path.join(BASE, 'audio'), filename)


@app.route('/api/xml', methods=['GET'])
def get_xml():
    if not os.path.exists(XML_PATH):
        return jsonify({'error': 'story.xml not found'}), 404
    return send_file(XML_PATH, mimetype='application/xml')


@app.route('/api/xml', methods=['PUT'])
def put_xml():
    data = request.get_data(as_text=True)
    try:
        root = ET.fromstring(data)
    except ET.ParseError as e:
        return jsonify({'error': f'XML parse error: {e}'}), 400
    if os.path.exists(XML_PATH):
        shutil.copy2(XML_PATH, XML_PATH + '.bak')
    ET.indent(root, space='  ')
    xml_bytes = ET.tostring(root, encoding='utf-8', xml_declaration=True)
    with open(XML_PATH, 'wb') as f:
        f.write(xml_bytes)
    return jsonify({'ok': True})


@app.route('/api/check', methods=['POST'])
def check_files():
    payload = request.get_json(silent=True) or {}
    paths = payload.get('paths', [])
    result = {}
    for p in paths:
        if not p:
            continue
        full = os.path.normpath(os.path.join(BASE, p))
        if not full.startswith(BASE + os.sep):
            result[p] = False
            continue
        result[p] = os.path.isfile(full)
    return jsonify(result)


if __name__ == '__main__':
    app.run(host='127.0.0.1', port=5000, debug=True)
