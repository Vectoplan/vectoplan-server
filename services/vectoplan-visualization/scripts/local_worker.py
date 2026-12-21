"""Run a per-checkout Windows GPU worker with a private local Python environment."""
from hashlib import sha256
import os
from pathlib import Path
import subprocess
import sys
import time

SERVICE=Path(__file__).resolve().parents[1]
ROOT=SERVICE.parents[3]
HOME=Path(os.environ.get("LOCALAPPDATA",Path.home()))/"VECTOPLAN"/"Render"/sha256(str(ROOT).encode()).hexdigest()[:12]
PYTHON=HOME/"venv"/"Scripts"/"python.exe"
STOP=HOME/"stop"
LOG=HOME/"worker.log"


def active():
    if not HOME.exists():
        return False
    import msvcrt
    with (HOME/"lock").open("a+b") as lock:
        try:
            lock.seek(0)
            msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
            msvcrt.locking(lock.fileno(),msvcrt.LK_UNLCK,1)
        except OSError:
            return True
    return False


def main(action):
    if os.name!="nt":
        raise SystemExit("Windows launcher only. Use render_worker.py directly on Linux.")
    if action=="install":
        HOME.mkdir(exist_ok=True,parents=True)
        if not PYTHON.is_file():
            subprocess.check_call([sys.executable,"-m","venv",str(HOME/"venv")])
        subprocess.check_call([str(PYTHON),"-m","pip","install","-r",str(SERVICE/"requirements-worker.txt")])
        (HOME/"enabled").touch()
        return
    if not (HOME/"enabled").exists():
        return
    if action=="status":
        print("Worker aktiv" if active() else "Worker inaktiv",LOG)
        return
    if action=="stop":
        STOP.touch()
        return
    if action!="start":
        raise SystemExit("install | start | status | stop")
    if active():
        if not STOP.exists():
            return
        for _ in range(60):
            if not active():
                break
            time.sleep(.15)
        if active():
            raise SystemExit("Worker beendet noch den letzten Auftrag.")
    sys.path.insert(0,str(ROOT))
    from intranet_runtime import settings
    cfg=settings()
    STOP.unlink(missing_ok=True)
    env=dict(os.environ,PYTHONUNBUFFERED="1",PYTHONDONTWRITEBYTECODE="1",PYTHONIOENCODING="utf-8",
             VISUALIZATION_WORKER_SECRET=sha256((cfg["JANY_SERVICE_SECRET"]+":render:v1:worker").encode()).hexdigest(),
             VISUALIZATION_URL="http://127.0.0.1:"+str(5112+int(cfg.get("JANY_PORT_OFFSET","3000"))),
             VISUALIZATION_LOCAL_DIR=str(HOME))
    if LOG.exists() and LOG.stat().st_size>4*1024**2:
        LOG.replace(HOME/"previous.log")
    with LOG.open("ab") as out:
        subprocess.Popen([str(PYTHON),str(SERVICE/"scripts/render_worker.py")],
                         stdin=subprocess.DEVNULL,stdout=out,stderr=subprocess.STDOUT,
                         env=env,cwd=HOME,creationflags=subprocess.CREATE_NO_WINDOW|subprocess.CREATE_NEW_PROCESS_GROUP)
    for _ in range(70):
        if active():
            print("[VECTOPLAN] Lokaler Render-Worker bereit.")
            return
        time.sleep(.15)
    raise SystemExit(f"Render-Worker konnte nicht starten. Details in {LOG}")


if __name__=="__main__":
    main(sys.argv[1] if len(sys.argv)>1 else "status")
