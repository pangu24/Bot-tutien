import os
import psutil
import time
import json
import threading
from datetime import datetime, timedelta
from collections import deque
import socketio

class SystemMonitor:
    def __init__(self):
        self.metrics = {
            'cpu_percent': deque(maxlen=60),  # 60 minutes of data
            'memory_percent': deque(maxlen=60),
            'disk_usage': deque(maxlen=60),
            'network_io': deque(maxlen=60),
            'processes': [],
            'bot_usage_24h': deque(maxlen=1440),  # 24 hours in minutes
            'last_update': datetime.now()
        }
        
        self.bot_processes = []
        self.monitoring = False
        self.monitor_thread = None
        
    def start_monitoring(self):
        """Start system monitoring in background thread"""
        if self.monitoring:
            return
            
        self.monitoring = True
        self.monitor_thread = threading.Thread(target=self._monitor_loop, daemon=True)
        self.monitor_thread.start()
        print("🔍 System monitoring started")
        
    def stop_monitoring(self):
        """Stop system monitoring"""
        self.monitoring = False
        if self.monitor_thread:
            self.monitor_thread.join(timeout=5)
        print("🛑 System monitoring stopped")
        
    def _monitor_loop(self):
        """Main monitoring loop"""
        while self.monitoring:
            try:
                self._collect_metrics()
                time.sleep(60)  # Update every minute
            except Exception as e:
                print(f"❌ Error in monitoring loop: {e}")
                time.sleep(60)
                
    def _collect_metrics(self):
        """Collect system metrics"""
        try:
            # CPU usage
            cpu_percent = psutil.cpu_percent(interval=1)
            self.metrics['cpu_percent'].append({
                'timestamp': datetime.now().isoformat(),
                'value': cpu_percent
            })
            
            # Memory usage
            memory = psutil.virtual_memory()
            self.metrics['memory_percent'].append({
                'timestamp': datetime.now().isoformat(),
                'value': memory.percent,
                'total': memory.total,
                'available': memory.available,
                'used': memory.used
            })
            
            # Disk usage
            disk = psutil.disk_usage('/')
            self.metrics['disk_usage'].append({
                'timestamp': datetime.now().isoformat(),
                'percent': (disk.used / disk.total) * 100,
                'total': disk.total,
                'used': disk.used,
                'free': disk.free
            })
            
            # Network I/O
            network = psutil.net_io_counters()
            self.metrics['network_io'].append({
                'timestamp': datetime.now().isoformat(),
                'bytes_sent': network.bytes_sent,
                'bytes_recv': network.bytes_recv,
                'packets_sent': network.packets_sent,
                'packets_recv': network.packets_recv
            })
            
            # Bot processes
            self._update_bot_processes()
            
            # Bot usage (simulate - in real implementation, this would come from bot logs)
            self._update_bot_usage()
            
            self.metrics['last_update'] = datetime.now()
            
        except Exception as e:
            print(f"❌ Error collecting metrics: {e}")
            
    def _update_bot_processes(self):
        """Update bot processes information"""
        try:
            processes = []
            for proc in psutil.process_iter(['pid', 'name', 'cpu_percent', 'memory_percent', 'create_time', 'cmdline']):
                try:
                    # Check if it's a Node.js process running our bot
                    if proc.info['name'] and 'node' in proc.info['name'].lower():
                        cmdline = ' '.join(proc.info['cmdline']) if proc.info['cmdline'] else ''
                        if 'index.js' in cmdline or 'bot' in cmdline.lower():
                            processes.append({
                                'pid': proc.info['pid'],
                                'name': proc.info['name'],
                                'cpu_percent': proc.info['cpu_percent'],
                                'memory_percent': proc.info['memory_percent'],
                                'create_time': datetime.fromtimestamp(proc.info['create_time']).isoformat(),
                                'cmdline': cmdline,
                                'status': 'running'
                            })
                except (psutil.NoSuchProcess, psutil.AccessDenied):
                    continue
                    
            self.metrics['processes'] = processes
            
        except Exception as e:
            print(f"❌ Error updating processes: {e}")
            
    def _update_bot_usage(self):
        """Update bot usage statistics (simulated)"""
        try:
            # In real implementation, this would read from bot logs
            # For now, we'll simulate some usage data
            current_hour = datetime.now().hour
            
            # Simulate higher usage during peak hours (9-17)
            if 9 <= current_hour <= 17:
                base_usage = 50
            else:
                base_usage = 20
                
            # Add some randomness
            import random
            usage = base_usage + random.randint(-10, 20)
            usage = max(0, min(100, usage))  # Clamp between 0-100
            
            self.metrics['bot_usage_24h'].append({
                'timestamp': datetime.now().isoformat(),
                'value': usage,
                'hour': current_hour
            })
            
        except Exception as e:
            print(f"❌ Error updating bot usage: {e}")
            
    def get_current_metrics(self):
        """Get current system metrics"""
        return {
            'cpu': {
                'current': self.metrics['cpu_percent'][-1]['value'] if self.metrics['cpu_percent'] else 0,
                'history': list(self.metrics['cpu_percent'])
            },
            'memory': {
                'current': self.metrics['memory_percent'][-1] if self.metrics['memory_percent'] else {},
                'history': list(self.metrics['memory_percent'])
            },
            'disk': {
                'current': self.metrics['disk_usage'][-1] if self.metrics['disk_usage'] else {},
                'history': list(self.metrics['disk_usage'])
            },
            'network': {
                'current': self.metrics['network_io'][-1] if self.metrics['network_io'] else {},
                'history': list(self.metrics['network_io'])
            },
            'processes': self.metrics['processes'],
            'bot_usage': {
                'current': self.metrics['bot_usage_24h'][-1]['value'] if self.metrics['bot_usage_24h'] else 0,
                'history': list(self.metrics['bot_usage_24h'])
            },
            'last_update': self.metrics['last_update'].isoformat(),
            'system_info': self._get_system_info()
        }
        
    def _get_system_info(self):
        """Get system information"""
        try:
            return {
                'platform': os.name,
                'system': os.uname().sysname if hasattr(os, 'uname') else 'Windows',
                'release': os.uname().release if hasattr(os, 'uname') else 'Unknown',
                'machine': os.uname().machine if hasattr(os, 'uname') else 'Unknown',
                'processor': psutil.cpu_count(),
                'boot_time': datetime.fromtimestamp(psutil.boot_time()).isoformat(),
                'uptime': str(datetime.now() - datetime.fromtimestamp(psutil.boot_time()))
            }
        except Exception as e:
            print(f"❌ Error getting system info: {e}")
            return {}
            
    def get_process_details(self, pid):
        """Get detailed information about a specific process"""
        try:
            proc = psutil.Process(pid)
            return {
                'pid': proc.pid,
                'name': proc.name(),
                'status': proc.status(),
                'cpu_percent': proc.cpu_percent(),
                'memory_percent': proc.memory_percent(),
                'memory_info': proc.memory_info()._asdict(),
                'create_time': datetime.fromtimestamp(proc.create_time()).isoformat(),
                'cmdline': proc.cmdline(),
                'cwd': proc.cwd(),
                'exe': proc.exe(),
                'connections': len(proc.connections()),
                'open_files': len(proc.open_files()),
                'threads': proc.num_threads()
            }
        except (psutil.NoSuchProcess, psutil.AccessDenied) as e:
            return {'error': str(e)}
            
    def kill_process(self, pid):
        """Kill a specific process"""
        try:
            proc = psutil.Process(pid)
            proc.kill()
            return {'success': True, 'message': f'Process {pid} killed successfully'}
        except (psutil.NoSuchProcess, psutil.AccessDenied) as e:
            return {'success': False, 'error': str(e)}

# Global system monitor instance
system_monitor = SystemMonitor()

def start_system_monitoring():
    """Start system monitoring"""
    system_monitor.start_monitoring()
    
def stop_system_monitoring():
    """Stop system monitoring"""
    system_monitor.stop_monitoring()
    
def get_system_metrics():
    """Get current system metrics"""
    return system_monitor.get_current_metrics()
    
def get_process_details(pid):
    """Get process details"""
    return system_monitor.get_process_details(pid)
    
def kill_process(pid):
    """Kill process"""
    return system_monitor.kill_process(pid)
