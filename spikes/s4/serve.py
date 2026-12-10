# Spike S4: hands packages to the QEMU VM and takes its result files back. Throwaway.
# Listens on the host's loopback only; inside the VM (QEMU user networking) it is 10.0.2.2.
#   python3 -I serve.py <folder-to-serve> [port]
#   VM: curl -O http://10.0.2.2:8044/<file>        curl -T results.jsonl http://10.0.2.2:8044/
import functools, http.server, os, re, sys

root = os.path.abspath(sys.argv[1])
port = int(sys.argv[2]) if len(sys.argv) > 2 else 8044
results = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'results')

class Handler(http.server.SimpleHTTPRequestHandler):
    def do_PUT(self):
        name = re.sub(r'[^\w.-]', '_', os.path.basename(self.path)) or 'upload'
        length = int(self.headers.get('Content-Length', 0))
        if length > 10_000_000:
            self.send_error(413)
            return
        os.makedirs(results, exist_ok=True)
        with open(os.path.join(results, name), 'wb') as f:
            f.write(self.rfile.read(length))
        self.send_response(201)
        self.end_headers()

http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(Handler, directory=root)).serve_forever()
