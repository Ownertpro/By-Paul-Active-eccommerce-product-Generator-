
import React, { useState } from 'react';
import { CodeIcon } from './icons/CodeIcon';

const phpCode = `
<?php
// ===============================================================
// 💾 API PARA GUARDAR PRODUCTOS (React Frontend -> MySQL)
// Versión mejorada: guarda imágenes en public/uploads/all
// y almacena en la base de datos solo "uploads/all/..."
// ===============================================================

// --- Cabeceras CORS ---
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, Authorization");
if ($_SERVER['REQUEST_METHOD'] == 'OPTIONS') {
    http_response_code(200);
    exit;
}
header("Content-Type: application/json; charset=UTF-8");

// --- Validar método ---
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'Method Not Allowed']);
    exit;
}

// -------------------- CONFIGURACIÓN --------------------
define('DB_HOST', 'localhost');
define('DB_USER', 'paul_comprasparuser');
define('DB_PASS', 'Team-Nogardd123');
define('DB_NAME', 'paul_comprasparbase');
define('UPLOAD_DIR', __DIR__ . '/public/uploads/all/'); // ruta física
define('UPLOAD_URL', 'uploads/all/'); // ruta que se guardará en la DB

// ===============================================================
// 🔗 CONEXIÓN MYSQL
// ===============================================================
mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);
try {
    $conexion = new mysqli(DB_HOST, DB_USER, DB_PASS, DB_NAME);
    $conexion->set_charset("utf8mb4");
} catch (mysqli_sql_exception $e) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'Database connection failed: ' . $e->getMessage()]);
    exit;
}

// ===============================================================
// 📥 OBTENER DATOS DE ENTRADA
// ===============================================================
$input = json_decode(file_get_contents('php://input'), true);
if (json_last_error() !== JSON_ERROR_NONE || $input === null) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'Invalid JSON payload.']);
    exit;
}

$productName = trim($input['productName'] ?? '');
if (empty($productName)) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => "Field 'productName' is required."]);
    exit;
}

// ===============================================================
// 🖼️ FUNCIÓN PARA PROCESAR IMAGEN Y GUARDAR EN public/uploads/all
// ===============================================================
function process_and_save_image($base64_string, $product_name, $conexion) {
    if (empty($base64_string)) return null;

    if (preg_match('/^data:image\\/(\\w+);base64,/', $base64_string, $type)) {
        $data = substr($base64_string, strpos($base64_string, ',') + 1);
        $type = strtolower($type[1]);
        if (!in_array($type, ['jpg', 'jpeg', 'gif', 'png', 'webp'])) throw new Exception('Invalid image type');
        $data = base64_decode($data);
        if ($data === false) throw new Exception('base64_decode failed');
    } else {
        throw new Exception('Did not match data URI with image data');
    }

    // Asegurar que exista la carpeta
    if (!is_dir(UPLOAD_DIR)) mkdir(UPLOAD_DIR, 0777, true);

    $file_name = uniqid() . '.' . $type;
    $file_path = UPLOAD_DIR . $file_name;         // Ruta física real
    $db_path = UPLOAD_URL . $file_name;           // Ruta que se guarda en DB

    if (!file_put_contents($file_path, $data)) throw new Exception('Could not save image file');

    $file_size = strlen($data);
    $sql = "INSERT INTO uploads (file_original_name, file_name, user_id, file_size, extension, type, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())";
    $stmt = $conexion->prepare($sql);
    $original_name = $product_name . '.' . $type;
    $user_id = 9;
    $image_type = 'image';
    $stmt->bind_param("ssiiss", $original_name, $db_path, $user_id, $file_size, $type, $image_type);
    $stmt->execute();
    return $conexion->insert_id;
}

// ===============================================================
// 💾 INSERTAR PRODUCTO FINAL
// ===============================================================
try {
    $image_ids = [];
    $image1_id = process_and_save_image($input['imageUrl1'] ?? '', $productName, $conexion);
    if ($image1_id) $image_ids[] = $image1_id;

    $image2_id = process_and_save_image($input['imageUrl2'] ?? '', $productName, $conexion);
    if ($image2_id) $image_ids[] = $image2_id;

    $photos_ids_string = !empty($image_ids) ? implode(',', $image_ids) : null;
    $thumbnail_id_string = $image1_id ? strval($image1_id) : null;
    $meta_img_id_string = $thumbnail_id_string;

    $sql = "INSERT INTO products
            (name, added_by, user_id, category_id, photos, thumbnail_img, meta_img, tags, description,
             unit_price, current_stock, unit, meta_title, meta_description, meta_keywords, slug,
             choice_options, colors, published, approved, created_at, updated_at)
            VALUES (?, 'admin', 9, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, NOW(), NOW())";

    $stmt = $conexion->prepare($sql);
    if ($stmt === false) throw new Exception("Failed to prepare statement: " . $conexion->error);

    $name = $input['productName'];
    $description_to_save = $input['description'] ?? '';
    $tags_string = isset($input['tags']) && is_array($input['tags']) ? implode(', ', array_map('htmlspecialchars', $input['tags'])) : '';
    $unit_price = floatval(str_replace(['.', ','], '', $input['price'] ?? 0));
    $current_stock = 10;
    $unit = 'UNI';
    $meta_title = $name;
    $meta_description = $input['metaDescription'] ?? "Compra el $name al mejor precio en ComprasPar.com";
    $meta_keywords = $tags_string;
    $slug = strtolower(trim(preg_replace('/[^A-Za-z0-9-]+/', '-', $name))) . '-' . uniqid();
    $choice_options = '[]';
    $colors = '[]';

    $stmt->bind_param(
        "ssssssdisssssss",
        $name,
        $photos_ids_string,
        $thumbnail_id_string,
        $meta_img_id_string,
        $tags_string,
        $description_to_save,
        $unit_price,
        $current_stock,
        $unit,
        $meta_title,
        $meta_description,
        $meta_keywords,
        $slug,
        $choice_options,
        $colors
    );

    $stmt->execute();
    $new_id = $conexion->insert_id;

    echo json_encode(['ok' => true, 'message' => '✅ Producto guardado correctamente', 'id' => $new_id]);
    $stmt->close();
    $conexion->close();
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'Server script error: ' . $e->getMessage()]);
    exit;
}
?>
`;


export const ApiGuide: React.FC<{ onClose: () => void }> = ({ onClose }) => {
    const [copySuccess, setCopySuccess] = useState('');

    const handleCopy = () => {
        navigator.clipboard.writeText(phpCode.trim()).then(() => {
            setCopySuccess('¡Copiado!');
            setTimeout(() => setCopySuccess(''), 2000);
        }, () => {
            setCopySuccess('Error al copiar');
        });
    };

    return (
        <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center p-4 z-50 animate-fade-in">
            <div className="bg-gray-800 rounded-xl border border-gray-700 w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl">
                <header className="p-4 border-b border-gray-700 flex justify-between items-center">
                    <div className="flex items-center gap-3">
                        <CodeIcon className="w-6 h-6 text-purple-400" />
                        <h2 className="text-xl font-bold text-white">Solución para Error del Servidor (500)</h2>
                    </div>
                    <button onClick={onClose} className="text-gray-400 hover:text-white text-3xl leading-none">&times;</button>
                </header>
                
                <div className="p-6 overflow-y-auto">
                    <p className="text-gray-300 mb-4">
                        El error <strong>500</strong> significa que hay un problema en el script <strong>save-product.php</strong> de tu servidor. La aplicación frontend funciona correctamente, pero el backend está fallando.
                    </p>
                    <p className="text-gray-300 mb-6">
                        Para solucionarlo, reemplaza el contenido de tu archivo <code>save-product.php</code> con el siguiente código. Este código es <strong>100% compatible con tu base de datos</strong> y te mostrará errores detallados si algo sigue mal.
                    </p>
                    
                    <div className="bg-gray-900 rounded-lg p-4 relative">
                        <button 
                            onClick={handleCopy}
                            className="absolute top-2 right-2 bg-gray-700 hover:bg-purple-600 text-white text-xs font-bold py-1 px-3 rounded"
                        >
                            {copySuccess || 'Copiar'}
                        </button>
                        <pre className="text-sm text-white whitespace-pre-wrap overflow-x-auto max-h-60">
                            <code>{phpCode.trim()}</code>
                        </pre>
                    </div>

                     <div className="mt-6 p-4 bg-yellow-900/50 border border-yellow-700 rounded-lg">
                        <h3 className="font-bold text-yellow-300">¡Acción Requerida!</h3>
                        <p className="text-yellow-300 mt-2">
                            1. Después de copiar, <strong>DEBES</strong> editar el código y reemplazar <code>DB_HOST</code>, <code>DB_USER</code>, <code>DB_PASS</code> y <code>DB_NAME</code> con tus credenciales reales.
                        </p>
                         <p className="text-yellow-300 mt-2">
                            2. Revisa los valores fijos como <code>user_id = 9</code> para asegurarte de que son correctos para tu sistema.
                        </p>
                    </div>
                </div>

                <footer className="p-4 border-t border-gray-700 text-right">
                    <button 
                        onClick={onClose}
                        className="px-6 py-2 bg-purple-600 text-white font-semibold rounded-lg shadow-md hover:bg-purple-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-gray-800 focus:ring-purple-500"
                    >
                        Entendido, cerrar
                    </button>
                </footer>
                 <style jsx>{`
                    .animate-fade-in {
                        animation: fadeIn 0.3s ease-in-out;
                    }
                    @keyframes fadeIn {
                        from { opacity: 0; }
                        to { opacity: 1; }
                    }
                `}</style>
            </div>
        </div>
    );
};
