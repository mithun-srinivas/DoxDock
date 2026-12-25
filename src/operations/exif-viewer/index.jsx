import { useJob } from '../../hooks/useJob.js'
import Dropzone from '../../components/Dropzone.jsx'
import { Details, JobStatus, CopyButton } from '../../components/ToolFields.jsx'
import Note from '../../components/Note.jsx'
import { readExif } from './helpers.js'
export default function ExifViewer() {
  const job = useJob()
  const data = job.result
  return (
    <div className="space-y-4">
      <Dropzone
        multiple={false}
        accept="image/jpeg,image/png,image/tiff,image/heic"
        label="Choose a photo to inspect"
        hint="JPEG, PNG, TIFF or HEIC"
        onFiles={([file]) => job.run(() => readExif(file))}
      />
      <JobStatus job={job} />
      {data?.gps && (
        <Note type="warning" title="GPS location data detected">
          This photo may reveal where it was taken. Remove location tags before sharing.
          {data.coordinates && (
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <CopyButton value={data.coordinates}>{data.coordinates}</CopyButton>
              <a className="underline" href={'geo:' + data.coordinates.replace(' ', '')}>
                Open in maps
              </a>
            </div>
          )}
        </Note>
      )}
      {data &&
        (data.entries.length ? (
          <Details entries={data.entries} />
        ) : (
          <Note>No EXIF metadata found in this photo.</Note>
        ))}
    </div>
  )
}
