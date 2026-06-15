use crate::sqlite_repository::{AssetRecord, DocumentTextRecord, DocumentTextStatus};
use quick_xml::{events::Event, reader::Reader};
use std::{fs::File, io::Read, path::Path};
use zip::ZipArchive;

const DOCX_DOCUMENT_XML_PATH: &str = "word/document.xml";

pub fn extract_docx_text(path: &Path) -> Result<String, String> {
    let file =
        File::open(path).map_err(|error| format!("docxファイルを開けませんでした: {error}"))?;
    let mut archive = ZipArchive::new(file)
        .map_err(|error| format!("docx zipを読み込めませんでした: {error}"))?;
    let mut document_xml = archive.by_name(DOCX_DOCUMENT_XML_PATH).map_err(|error| {
        format!("{DOCX_DOCUMENT_XML_PATH}をdocx内から読み込めませんでした: {error}")
    })?;
    let mut xml = String::new();
    document_xml.read_to_string(&mut xml).map_err(|error| {
        format!("docx本文XMLをUTF-8テキストとして読み込めませんでした: {error}")
    })?;

    extract_text_from_document_xml(&xml)
}

pub fn extract_text_from_document_xml(xml: &str) -> Result<String, String> {
    let mut reader = Reader::from_str(xml);
    reader.config_mut().trim_text(false);

    let mut paragraphs = Vec::new();
    let mut current_paragraph = String::new();
    let mut in_text_node = false;

    loop {
        match reader.read_event() {
            Ok(Event::Start(element)) => match element.local_name().as_ref() {
                b"t" => in_text_node = true,
                b"tab" => current_paragraph.push('\t'),
                b"br" | b"cr" => current_paragraph.push('\n'),
                _ => {}
            },
            Ok(Event::Empty(element)) => match element.local_name().as_ref() {
                b"tab" => current_paragraph.push('\t'),
                b"br" | b"cr" => current_paragraph.push('\n'),
                _ => {}
            },
            Ok(Event::Text(text)) => {
                if in_text_node {
                    let decoded = text.xml_content().map_err(|error| {
                        format!("docx本文テキストをデコードできませんでした: {error}")
                    })?;
                    current_paragraph.push_str(&decoded);
                }
            }
            Ok(Event::CData(text)) => {
                if in_text_node {
                    let decoded = text.decode().map_err(|error| {
                        format!("docx本文CDATAをデコードできませんでした: {error}")
                    })?;
                    current_paragraph.push_str(&decoded);
                }
            }
            Ok(Event::End(element)) => match element.local_name().as_ref() {
                b"t" => in_text_node = false,
                b"p" => {
                    let paragraph = current_paragraph.trim_end_matches('\n').to_string();

                    if !paragraph.trim().is_empty() {
                        paragraphs.push(paragraph);
                    }

                    current_paragraph.clear();
                }
                _ => {}
            },
            Ok(Event::Eof) => break,
            Err(error) => return Err(format!("docx本文XMLを解析できませんでした: {error}")),
            _ => {}
        }
    }

    let tail = current_paragraph.trim_end_matches('\n').to_string();

    if !tail.trim().is_empty() {
        paragraphs.push(tail);
    }

    Ok(paragraphs.join("\n"))
}

pub fn build_document_text_record(asset: &AssetRecord, extracted_at: &str) -> DocumentTextRecord {
    if !is_docx_extension(&asset.extension) {
        return DocumentTextRecord {
            asset_id: asset.id.clone(),
            file_path: asset.file_path.clone(),
            extracted_text: String::new(),
            extracted_at: extracted_at.to_string(),
            source_modified_at: asset.modified_at.clone(),
            source_size: asset.size,
            status: DocumentTextStatus::Unsupported,
            error_message: None,
        };
    }

    match extract_docx_text(Path::new(&asset.file_path)) {
        Ok(extracted_text) => DocumentTextRecord {
            asset_id: asset.id.clone(),
            file_path: asset.file_path.clone(),
            extracted_text,
            extracted_at: extracted_at.to_string(),
            source_modified_at: asset.modified_at.clone(),
            source_size: asset.size,
            status: DocumentTextStatus::Ready,
            error_message: None,
        },
        Err(error) => DocumentTextRecord {
            asset_id: asset.id.clone(),
            file_path: asset.file_path.clone(),
            extracted_text: String::new(),
            extracted_at: extracted_at.to_string(),
            source_modified_at: asset.modified_at.clone(),
            source_size: asset.size,
            status: DocumentTextStatus::Failed,
            error_message: Some(error),
        },
    }
}

pub fn should_reuse_document_text(existing: &DocumentTextRecord, asset: &AssetRecord) -> bool {
    existing.file_path == asset.file_path
        && existing.source_modified_at == asset.modified_at
        && existing.source_size == asset.size
}

fn is_docx_extension(extension: &str) -> bool {
    extension
        .trim()
        .trim_start_matches('.')
        .eq_ignore_ascii_case("docx")
}

#[cfg(test)]
mod tests {
    use crate::{
        document_text::{build_document_text_record, extract_docx_text},
        sqlite_repository::{AssetRecord, DocumentTextStatus},
    };
    use std::{
        fs,
        io::Write,
        path::{Path, PathBuf},
        time::{SystemTime, UNIX_EPOCH},
    };
    use zip::{write::SimpleFileOptions, ZipWriter};

    fn test_document_path(extension: &str) -> PathBuf {
        let suffix = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system time should be after UNIX epoch")
            .as_nanos();
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("target")
            .join(format!("sebastian-document-text-{suffix}.{extension}"))
    }

    fn write_test_docx(path: &Path, document_xml: &str) {
        let file = fs::File::create(path).expect("test docx should be created");
        let mut archive = ZipWriter::new(file);
        archive
            .start_file("word/document.xml", SimpleFileOptions::default())
            .expect("document.xml should start");
        archive
            .write_all(document_xml.as_bytes())
            .expect("document.xml should be written");
        archive.finish().expect("test docx should finish");
    }

    fn sample_asset(path: &Path, extension: &str) -> AssetRecord {
        AssetRecord {
            id: path.to_string_lossy().to_string(),
            file_path: path.to_string_lossy().to_string(),
            file_name: format!("lesson{extension}"),
            parent_path: path
                .parent()
                .unwrap_or_else(|| Path::new(""))
                .to_string_lossy()
                .to_string(),
            parent_folder_name: "target".to_string(),
            extension: extension.to_string(),
            modified_at: Some("2026-06-14T00:00:00.000Z".to_string()),
            size: Some(128),
            indexed_at: "2026-06-14T00:00:00.000Z".to_string(),
        }
    }

    #[test]
    fn extract_docx_text_reads_document_xml_body() {
        let path = test_document_path("docx");
        write_test_docx(
            &path,
            r#"<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t>最初の段落</w:t></w:r></w:p>
    <w:p><w:r><w:t>Second </w:t></w:r><w:r><w:t>paragraph</w:t></w:r></w:p>
  </w:body>
</w:document>"#,
        );

        let text = extract_docx_text(&path).expect("docx text should extract");
        let _ = fs::remove_file(path);

        assert_eq!(text, "最初の段落\nSecond paragraph");
    }

    #[test]
    fn build_document_text_record_marks_broken_docx_as_failed() {
        let path = test_document_path("docx");
        fs::write(&path, b"not a docx").expect("broken docx should be saved");
        let asset = sample_asset(&path, ".docx");

        let record = build_document_text_record(&asset, "2026-06-14T01:00:00.000Z");
        let _ = fs::remove_file(path);

        assert_eq!(record.status, DocumentTextStatus::Failed);
        assert_eq!(record.extracted_text, "");
        assert!(record
            .error_message
            .as_deref()
            .unwrap_or("")
            .contains("docx"));
    }

    #[test]
    fn build_document_text_record_marks_pdf_as_unsupported() {
        let path = PathBuf::from("C:\\Materials\\lesson.pdf");
        let asset = sample_asset(&path, ".pdf");

        let record = build_document_text_record(&asset, "2026-06-14T01:00:00.000Z");

        assert_eq!(record.status, DocumentTextStatus::Unsupported);
        assert_eq!(record.extracted_text, "");
        assert_eq!(record.error_message, None);
    }
}
