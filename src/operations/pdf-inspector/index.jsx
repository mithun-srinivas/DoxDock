import Dropzone from '../../components/Dropzone.jsx'
import Note from '../../components/Note.jsx'
import { Details, JobStatus } from '../../components/ToolFields.jsx'
import { useJob } from '../../hooks/useJob.js'
import { inspect } from './helpers.js'
export default function Inspector() {
  const job = useJob()
  return (
    <div className="space-y-4">
      <Dropzone
        label="Choose a PDF to inspect"
        accept="application/pdf,.pdf"
        multiple={false}
        onFiles={([file]) => job.run(() => inspect(file))}
      />
      <JobStatus job={job} />
      {job.result && (
        <>
          <Details entries={job.result.summary} />
          {job.result.locked ? (
            <Note>Document details are unavailable for encrypted PDFs.</Note>
          ) : (
            <Details entries={job.result.pages} />
          )}
        </>
      )}
    </div>
  )
}
